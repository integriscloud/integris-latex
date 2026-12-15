import { Prisma, type Template } from '@integris/db';
import {
  COMPILE_OUTPUT_BUCKET,
  CV_DATA_FILE,
  LETTER_DATA_FILE,
  CV_PALETTE_IDS,
  type CvPresetPalette,
  DEFAULT_CV_PALETTE,
  PALETTE_PREVIEW_JOB_PREFIX,
  PROJECTS_BUCKET,
  type PalettePreviews,
  palettePreviewsSchema,
  TEMPLATE_ARCHIVE_URL_SECONDS,
  TEMPLATE_LANGUAGES,
  type TemplateLanguage,
  type TemplatePreviewJob,
  type TemplatePreviewResult,
  templatePalettePreviewKey,
  TEMPLATES_BUCKET,
  templateVariantPrefix,
} from '@integris/shared';
import { Injectable, Logger } from '@nestjs/common';
import { zipSync } from 'fflate';
import { PrismaService } from '../prisma/prisma.service.js';
import { TemplateFilesService } from '../projects/template-files.service.js';
import { StorageService } from '../storage/storage.service.js';
import { CompileQueueService } from './compile-queue.service.js';

/** Palettes drawn beforehand: every preset but the default one, which the gallery shows. */
const PALETTES = CV_PALETTE_IDS.filter(
  (id) => id !== (DEFAULT_CV_PALETTE.kind === 'preset' ? DEFAULT_CV_PALETTE.id : ''),
);
/** Templates whose palettes are scheduled in one sweep (a job per palette, two compilations). */
const TEMPLATES_PER_SWEEP = 2;
/** Queue priority: after the gallery's previews, themselves after every compilation. */
const PALETTE_PREVIEW_PRIORITY = 20;

const PALETTE_LINE = /^(\\renewcommand\{\\IntegrisPalette\}\{)[a-z]+(\}.*)$/m;

const jobIdOf = (templateId: string, palette: string, sourceHash: string) =>
  `${PALETTE_PREVIEW_JOB_PREFIX}${templateId}-${palette}-${sourceHash.slice(0, 16)}`;
/** Sources of a palette's preview (projects bucket, read by the worker by a presigned URL). */
const archiveKeyOf = (templateId: string, palette: string, sourceHash: string) =>
  `palette-previews/${templateId}/${palette}-${sourceHash.slice(0, 16)}.zip`;

/** Stored palette previews, or none for other sources. */
export function storedPalettePreviews(value: Prisma.JsonValue, sourceHash: string | null) {
  const parsed = palettePreviewsSchema.safeParse(value);
  return parsed.success && parsed.data.hash === sourceHash ? parsed.data : null;
}

type Row = Pick<Template, 'id' | 'storageKey' | 'languages' | 'sourceHash' | 'palettePreviews'>;

/**
 * First pages of the CVs of the wizard v2 in each preset palette (docs/spec.md, "Lot
 * Perfectionnement V1", point 3 bis), made once the gallery's preview of the same sources is
 * ready: the wizard then shows a palette instantly. Each palette is a preview job of the compile
 * queue (two variants), behind the gallery's previews; a failed palette is not retried before the
 * sources change, and the wizard compiles it on demand instead.
 */
@Injectable()
export class PalettePreviewsService {
  private readonly logger = new Logger(PalettePreviewsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly queue: CompileQueueService,
    private readonly files: TemplateFilesService,
  ) {}

  /** Schedules or collects the palettes of the CV templates whose gallery preview is ready. */
  async sweep(): Promise<void> {
    const rows = await this.prisma.client.template.findMany({
      // CVs and cover letters of the wizard v2.
      where: {
        OR: [{ fields: { has: 'sections' } }, { fields: { has: 'letter' } }],
        previewError: null,
      },
      select: {
        id: true,
        storageKey: true,
        languages: true,
        sourceHash: true,
        previewHash: true,
        palettePreviews: true,
      },
    });
    let scheduled = 0;
    for (const row of rows) {
      if (!row.sourceHash || row.previewHash !== row.sourceHash) continue;
      const stored = storedPalettePreviews(row.palettePreviews, row.sourceHash);
      const missing = PALETTES.filter((palette) => !this.done(row, stored, palette));
      if (!missing.length) continue;
      try {
        if (await this.scheduleMissing(row, missing, scheduled < TEMPLATES_PER_SWEEP))
          scheduled += 1;
      } catch (error) {
        this.logger.warn({ templateId: row.id, err: (error as Error).message }, 'Palettes skipped');
      }
    }
  }

  private done(row: Row, stored: PalettePreviews | null, palette: CvPresetPalette): boolean {
    if (stored?.failed.includes(palette)) return true;
    return row.languages.every(
      (language) => stored?.images[language as TemplateLanguage]?.[palette],
    );
  }

  /** Collects the jobs that ended; schedules the others when `schedule`. True when it did. */
  private async scheduleMissing(
    row: Row,
    missing: readonly CvPresetPalette[],
    schedule: boolean,
  ): Promise<boolean> {
    const sourceHash = row.sourceHash!;
    const toSchedule: CvPresetPalette[] = [];
    for (const palette of missing) {
      const jobId = jobIdOf(row.id, palette, sourceHash);
      const status = await this.queue.previewStatus(jobId);
      if (status.state === 'completed') await this.finish(jobId, status.result);
      else if (status.state === 'failed') await this.finish(jobId, null);
      else if (status.state === 'missing') toSchedule.push(palette);
    }
    if (!schedule || !toSchedule.length) return false;
    const archive = await this.storage.get(TEMPLATES_BUCKET, row.storageKey);
    const content = await this.files.read(archive);
    // Sources from before the wizard v2 (no data file): nothing to draw, never retried.
    const dataFile = content.files.some((file) => file.path.endsWith(LETTER_DATA_FILE))
      ? LETTER_DATA_FILE
      : CV_DATA_FILE;
    if (!content.files.some((file) => file.path.endsWith(dataFile))) {
      await this.prisma.client.template.update({
        where: { id: row.id },
        data: {
          palettePreviews: { hash: sourceHash, images: {}, failed: [...PALETTES] },
        },
      });
      return false;
    }
    for (const palette of toSchedule) {
      // The gallery's sources, with the palette changed in each data file.
      const entries: Record<string, Uint8Array> = {};
      for (const file of content.files) {
        const isData =
          file.kind === 'TEXT' &&
          row.languages.some(
            (language) =>
              file.path ===
              `${templateVariantPrefix(row.languages, language as TemplateLanguage)}${dataFile}`,
          );
        entries[file.path] = isData
          ? encoder.encode(decoder.decode(file.bytes).replace(PALETTE_LINE, `$1${palette}$2`))
          : file.bytes;
      }
      const zip = zipSync(entries, { level: 6 });
      const archiveKey = archiveKeyOf(row.id, palette, sourceHash);
      await this.storage.put(PROJECTS_BUCKET, archiveKey, zip);
      const variants: TemplatePreviewJob['variants'] = TEMPLATE_LANGUAGES.filter((language) =>
        row.languages.includes(language),
      ).map((language) => ({
        language,
        folder: row.languages.length > 1 ? language : '-',
        mainFile: 'main.tex',
        pages: [1],
        outputKeys: [templatePalettePreviewKey(row.id, language, palette, sourceHash)],
      }));
      await this.queue.addPreview(
        jobIdOf(row.id, palette, sourceHash),
        {
          templateId: row.id,
          sourceHash,
          archiveUrl: await this.storage.presignGet(
            PROJECTS_BUCKET,
            archiveKey,
            TEMPLATE_ARCHIVE_URL_SECONDS,
          ),
          archiveBytes: zip.length,
          variants,
        },
        PALETTE_PREVIEW_PRIORITY,
      );
    }
    return true;
  }

  /** True for a job of a palette preview (`tpl-pal-…`). */
  handles(jobId: string): boolean {
    return jobId.startsWith(PALETTE_PREVIEW_JOB_PREFIX);
  }

  /** Stores the images of a finished palette job, when the template still has the same sources. */
  async finish(jobId: string, result: TemplatePreviewResult | null): Promise<void> {
    const match = /^tpl-pal-(.+)-([a-z]+)-([0-9a-f]{16})$/.exec(jobId);
    if (!match) return;
    const [, templateId, palette, hashStart] = match as unknown as [string, string, string, string];
    await this.storage
      .deleteKeys(PROJECTS_BUCKET, [archiveKeyOf(templateId, palette, hashStart)])
      .catch(() => undefined);
    if (!(PALETTES as readonly string[]).includes(palette)) return;
    const preset = palette as CvPresetPalette;
    const template = await this.prisma.client.template.findUnique({ where: { id: templateId } });
    if (!template?.sourceHash?.startsWith(hashStart)) return;
    const sourceHash = template.sourceHash;
    const failures = Object.values(result?.failures ?? {});
    if (result && failures.length && failures.every((item) => item === 'sources_unavailable')) {
      // The archive link expired while the job waited: a new job next time.
      await this.queue.forget(jobId);
      return;
    }
    const previous = palettePreviewsSchema.safeParse(template.palettePreviews);
    const stored: PalettePreviews =
      previous.success && previous.data.hash === sourceHash
        ? previous.data
        : { hash: sourceHash, images: {}, failed: [] };
    let failed = !result;
    for (const language of TEMPLATE_LANGUAGES) {
      if (!template.languages.includes(language)) continue;
      const key = templatePalettePreviewKey(template.id, language, palette, sourceHash);
      const images = result?.previews[language];
      // Only the key the API chose is kept: the worker's answer is never trusted beyond it.
      if (images && images.pages.length === 1 && images.pages[0] === key) {
        stored.images[language] = {
          ...stored.images[language],
          [palette]: { key, width: images.width, height: images.height },
        };
      } else {
        failed = true;
      }
    }
    if (failed && !stored.failed.includes(preset)) stored.failed.push(preset);
    await this.prisma.client.template.update({
      where: { id: template.id },
      data: { palettePreviews: stored as Prisma.InputJsonObject },
    });
    // Images of older sources are dropped.
    if (previous.success && previous.data.hash !== sourceHash) {
      const old = Object.values(previous.data.images).flatMap((images) =>
        Object.values(images ?? {}).map((image) => image.key),
      );
      if (old.length)
        await this.storage.deleteKeys(COMPILE_OUTPUT_BUCKET, old).catch(() => undefined);
    }
    if (failed) this.logger.warn({ templateId, palette }, 'Palette preview failed');
  }
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();
