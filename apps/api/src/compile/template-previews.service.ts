import { Prisma, type Template } from '@integris/db';
import {
  COMPILE_OUTPUT_BUCKET,
  MAX_PROJECT_FILE_BYTES,
  TEMPLATE_ARCHIVE_ERRORS,
  TEMPLATE_ARCHIVE_URL_SECONDS,
  TEMPLATE_LANGUAGES,
  TEMPLATE_PREVIEW_FILES_SHOWN,
  type TemplateArchiveError,
  type TemplateLanguage,
  type TemplatePreviewDetail,
  type TemplatePreviewFailure,
  type TemplatePreviewJob,
  templateCacheKey,
  templatePreviewKey,
  templatePreviewPages,
  type TemplatePreviewResult,
  TEMPLATES_BUCKET,
} from '@integris/shared';
import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { ApiConfig } from '../config/api-config.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { describeTemplateFiles, sha256, variantOf } from '../projects/template-sources.js';
import { storedPreviews } from '../projects/templates.service.js';
import { guessMainFile, readProjectZip, ZipError } from '../projects/zip-import.js';
import { RedisService } from '../redis/redis.service.js';
import { StorageService } from '../storage/storage.service.js';
import { CompileQueueService, PREVIEW_JOB_PREFIX } from './compile-queue.service.js';
import { PalettePreviewsService } from './palette-previews.service.js';

const SWEEP_MS = 60_000;

/** Job id of the previews of one version of a template's sources. */
export const previewJobId = (templateId: string, sourceHash: string) =>
  `${PREVIEW_JOB_PREFIX}${templateId}-${sourceHash.slice(0, 16)}`;

type Row = Pick<Template, 'id' | 'storageKey' | 'languages' | 'sourceHash' | 'previewHash'>;

const noDetail: TemplatePreviewDetail = {
  language: null,
  mainFile: null,
  files: [],
  fileCount: 0,
  archiveError: null,
  issues: [],
};

const archiveErrorOf = (code: string): TemplateArchiveError =>
  (TEMPLATE_ARCHIVE_ERRORS as readonly string[]).includes(code)
    ? (code as TemplateArchiveError)
    : 'archive_invalid';

/**
 * First-page previews of the gallery (docs/spec.md, "Lot Perfectionnement V1"). Every minute,
 * templates whose sources changed (new `sourceHash`, set by the seed or when a template is added)
 * get a preview job in the compile queue, behind every compilation; the worker compiles each
 * language variant in the ordinary sandbox and draws its first page. A failure is kept until the
 * sources change again, with what its managers need to fix the archive (no `.tex` file, files
 * found, first TeX errors) and the template goes back to the drafts; only an expired archive
 * link is retried.
 */
@Injectable()
export class TemplatePreviewsService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(TemplatePreviewsService.name);
  private timer: ReturnType<typeof setInterval> | undefined;
  private first: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly redis: RedisService,
    private readonly queue: CompileQueueService,
    private readonly config: ApiConfig,
    private readonly palettes: PalettePreviewsService,
  ) {}

  onApplicationBootstrap(): void {
    // Tests call sweep() and finish() themselves (their queue is a double).
    if (this.config.env.NODE_ENV === 'test') return;
    this.queue.onPreview((jobId, result) => this.finish(jobId, result));
    this.first = setTimeout(() => void this.run(), 5_000).unref();
    this.timer = setInterval(() => void this.run(), SWEEP_MS).unref();
  }

  onModuleDestroy(): void {
    clearTimeout(this.first);
    clearInterval(this.timer);
  }

  private async run(): Promise<void> {
    try {
      const lock = await this.redis.client.set('lock:template-previews', '1', 'PX', SWEEP_MS, 'NX');
      if (lock !== 'OK') return;
      await this.sweep();
      // The palettes of the CVs once their gallery preview is ready (wizard v2).
      await this.palettes.sweep();
    } catch (error) {
      this.logger.error({ err: (error as Error).message }, 'Template preview sweep failed');
    }
  }

  /** Schedules or collects the previews of every template whose sources changed. */
  async sweep(): Promise<void> {
    const rows = await this.prisma.client.template.findMany({
      select: { id: true, storageKey: true, languages: true, sourceHash: true, previewHash: true },
    });
    for (const row of rows) {
      if (row.sourceHash && row.sourceHash === row.previewHash) continue;
      try {
        await this.schedule(row);
      } catch (error) {
        this.logger.warn({ templateId: row.id, err: (error as Error).message }, 'Preview skipped');
      }
    }
  }

  private async schedule(row: Row): Promise<void> {
    // A job of the known sources is checked first: nothing is downloaded while it waits.
    if (row.sourceHash && (await this.collect(previewJobId(row.id, row.sourceHash)))) return;
    const archive = await this.storage.get(TEMPLATES_BUCKET, row.storageKey);
    const sourceHash = sha256(archive);
    let content: Awaited<ReturnType<typeof readProjectZip>>;
    try {
      content = await this.read(archive);
    } catch (error) {
      if (!(error instanceof ZipError)) throw error;
      await this.prisma.client.template.update({ where: { id: row.id }, data: { sourceHash } });
      if (error.code === 'archive_empty') {
        await this.store(row.id, sourceHash, {}, 'empty_archive', noDetail);
      } else {
        await this.store(row.id, sourceHash, {}, 'invalid_archive', {
          ...noDetail,
          archiveError: archiveErrorOf(error.code),
        });
      }
      return;
    }
    if (row.sourceHash !== sourceHash) {
      // Templates added before the gallery, or sources replaced in the bucket: described again.
      const language = (row.languages[0] ?? 'fr') as TemplateLanguage;
      const { languages, fields } = describeTemplateFiles(content.files, language);
      await this.prisma.client.template.update({
        where: { id: row.id },
        data: { sourceHash, languages, fields },
      });
      row = { ...row, sourceHash, languages };
      if (await this.collect(previewJobId(row.id, sourceHash))) return;
    }
    const jobId = previewJobId(row.id, sourceHash);
    const variants: TemplatePreviewJob['variants'] = [];
    for (const language of TEMPLATE_LANGUAGES) {
      if (!row.languages.includes(language)) continue;
      const variant = variantOf(content, row.languages, language);
      const detail = { ...noDetail, language: row.languages.length > 1 ? language : null };
      if (!variant.files.length) {
        await this.store(row.id, sourceHash, {}, 'empty_archive', detail);
        return;
      }
      // Nothing to compile (images only, a PDF…): said now, no job.
      if (!variant.files.some((file) => file.path.toLowerCase().endsWith('.tex'))) {
        const paths = variant.files.map((file) => file.path).sort((a, b) => a.localeCompare(b));
        await this.store(row.id, sourceHash, {}, 'no_main_file', {
          ...detail,
          files: paths.slice(0, TEMPLATE_PREVIEW_FILES_SHOWN),
          fileCount: paths.length,
        });
        return;
      }
      const mainFile = guessMainFile(variant.files);
      const main = variant.files.find((file) => file.path === mainFile);
      const pages = templatePreviewPages(main ? new TextDecoder().decode(main.bytes) : '');
      variants.push({
        language,
        folder: row.languages.length > 1 ? language : '-',
        mainFile,
        pages,
        outputKeys: pages.map((_, index) =>
          templatePreviewKey(row.id, language, sourceHash, index + 1),
        ),
        cacheKey: templateCacheKey(row.id, language, sourceHash),
      });
    }
    if (!variants.length) {
      await this.store(row.id, sourceHash, {}, 'empty_archive', noDetail);
      return;
    }
    await this.queue.addPreview(jobId, {
      templateId: row.id,
      sourceHash,
      archiveUrl: await this.storage.presignGet(
        TEMPLATES_BUCKET,
        row.storageKey,
        TEMPLATE_ARCHIVE_URL_SECONDS,
      ),
      archiveBytes: archive.length,
      variants,
    });
  }

  /** True when the job exists: still waiting, or ended and its result stored now. */
  private async collect(jobId: string): Promise<boolean> {
    const status = await this.queue.previewStatus(jobId);
    if (status.state === 'missing') return false;
    // An end missed while the API was stopped is collected here.
    if (status.state === 'completed') await this.finish(jobId, status.result);
    if (status.state === 'failed') await this.finish(jobId, null);
    return true;
  }

  private read(archive: Uint8Array) {
    const { env } = this.config;
    return readProjectZip(archive, {
      maxFiles: env.ZIP_MAX_FILES,
      maxTotalBytes: env.ZIP_MAX_TOTAL_BYTES,
      maxFileBytes: MAX_PROJECT_FILE_BYTES,
      maxRatio: env.ZIP_MAX_RATIO,
      ratioMinBytes: env.ZIP_RATIO_MIN_BYTES,
      storageLeftBytes: Number.MAX_SAFE_INTEGER,
    });
  }

  /** Stores the images of a finished job, when the template still has the same sources. */
  async finish(jobId: string, result: TemplatePreviewResult | null): Promise<void> {
    if (this.palettes.handles(jobId)) return this.palettes.finish(jobId, result);
    const match = /^tpl-(.+)-([0-9a-f]{16})$/.exec(jobId);
    if (!match) return;
    const [, templateId, hashStart] = match;
    const template = await this.prisma.client.template.findUnique({ where: { id: templateId } });
    if (!template?.sourceHash?.startsWith(hashStart!)) return;
    const failures = Object.values(result?.failures ?? {});
    if (
      result &&
      failures.length &&
      failures.every((failure) => failure === 'sources_unavailable')
    ) {
      // The archive link expired while the job waited: a new job next time.
      await this.queue.forget(jobId);
      return;
    }
    // Only the keys the API chose are kept: the worker's answer is never trusted beyond them.
    const previews: TemplatePreviewResult['previews'] = {};
    for (const language of TEMPLATE_LANGUAGES) {
      const images = result?.previews[language];
      const expected = (page: number) =>
        templatePreviewKey(template.id, language, template.sourceHash!, page);
      if (images?.pages.every((key, index) => key === expected(index + 1))) {
        // The cache is kept only under the key the API chose.
        const cache = templateCacheKey(template.id, language, template.sourceHash!);
        previews[language] = {
          pages: images.pages,
          width: images.width,
          height: images.height,
          ...(images.cache === cache ? { cache } : {}),
        };
      }
    }
    if (!result) {
      await this.store(template.id, template.sourceHash, previews, 'internal', noDetail);
      return;
    }
    const failed = TEMPLATE_LANGUAGES.find((language) => result.failures[language]);
    if (!failed) {
      await this.store(template.id, template.sourceHash, previews, null, null);
      return;
    }
    // The first failed variant is described (a bilingual template is fixed one folder at a time).
    await this.store(template.id, template.sourceHash, previews, result.failures[failed]!, {
      ...noDetail,
      language: template.languages.length > 1 ? failed : null,
      mainFile: await this.mainFileOf(template, failed),
      issues: result.issues?.[failed] ?? [],
    });
  }

  /** Main file the preview of a variant compiled, read again from the archive. */
  private async mainFileOf(template: Template, language: TemplateLanguage): Promise<string | null> {
    try {
      const content = await this.read(
        await this.storage.get(TEMPLATES_BUCKET, template.storageKey),
      );
      return guessMainFile(variantOf(content, template.languages, language).files);
    } catch {
      return null;
    }
  }

  private async store(
    templateId: string,
    sourceHash: string,
    previews: TemplatePreviewResult['previews'],
    error: TemplatePreviewFailure | null,
    detail: TemplatePreviewDetail | null,
  ): Promise<void> {
    const template = await this.prisma.client.template.findUnique({ where: { id: templateId } });
    if (!template || template.sourceHash !== sourceHash) return;
    const old = storedPreviews(template.previews);
    // A failed language keeps its previous image, if any.
    const next = { ...old, ...previews };
    await this.prisma.client.template.update({
      where: { id: templateId },
      data: {
        previews: next as Prisma.InputJsonObject,
        previewHash: sourceHash,
        previewError: error,
        previewDetail: error && detail ? (detail as Prisma.InputJsonObject) : Prisma.DbNull,
        // A template that does not compile goes back to the drafts, with the explanation.
        ...(error ? { isPublished: false } : {}),
      },
    });
    const keysOf = (images: TemplatePreviewResult['previews'][TemplateLanguage]) =>
      images ? [...images.pages, ...(images.cache ? [images.cache] : [])] : [];
    const kept = new Set(Object.values(next).flatMap(keysOf));
    const dropped = Object.values(old)
      .flatMap(keysOf)
      .filter((key) => !kept.has(key));
    if (dropped.length) {
      await this.storage.deleteKeys(COMPILE_OUTPUT_BUCKET, dropped).catch(() => undefined);
    }
    if (error) this.logger.warn({ templateId, error }, 'Template preview failed');
  }
}
