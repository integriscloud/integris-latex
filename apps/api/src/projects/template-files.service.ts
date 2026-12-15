import type { Template } from '@integris/db';
import {
  CV_PHOTO,
  type CvData,
  type LetterData,
  MAX_PROJECT_FILE_BYTES,
  readStyleMeta,
  TEMPLATE_LIBRARY_KEY,
  type TemplateLanguage,
} from '@integris/shared';
import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { fail } from './projects.service.js';
import { ApiConfig } from '../config/api-config.js';
import { StorageService } from '../storage/storage.service.js';
import { assembleLetter, assembleVariant, variantOf } from './template-sources.js';
import { TemplatesService } from './templates.service.js';
import { type ExtractedFile, readProjectZip, ZipError } from './zip-import.js';

const decoder = new TextDecoder();

/** A CV template of the wizard v2: its main.tex describes a CV layout. */
export function isCvVariant(files: readonly ExtractedFile[]): boolean {
  const main = files.find((file) => file.path === 'main.tex');
  return Boolean(main && readStyleMeta(decoder.decode(main.bytes))?.cv);
}

/**
 * Sources of the templates for the wizard v2 (docs/spec.md, "Lot Perfectionnement V1", point
 * 3 bis): a template's variant, the common library, and a CV assembled with the user's data, as
 * the project would be created.
 */
@Injectable()
export class TemplateFilesService {
  private readonly logger = new Logger(TemplateFilesService.name);

  constructor(
    private readonly storage: StorageService,
    private readonly templates: TemplatesService,
    private readonly config: ApiConfig,
  ) {}

  /** Files of an archive, under the limits of a ZIP import. */
  async read(archive: Uint8Array): Promise<{ files: ExtractedFile[]; folders: string[] }> {
    const { env } = this.config;
    try {
      return await readProjectZip(archive, {
        maxFiles: env.ZIP_MAX_FILES,
        maxTotalBytes: env.ZIP_MAX_TOTAL_BYTES,
        maxFileBytes: MAX_PROJECT_FILE_BYTES,
        maxRatio: env.ZIP_MAX_RATIO,
        ratioMinBytes: env.ZIP_RATIO_MIN_BYTES,
        storageLeftBytes: Number.MAX_SAFE_INTEGER,
      });
    } catch (error) {
      if (!(error instanceof ZipError)) throw error;
      return fail(HttpStatus.UNPROCESSABLE_ENTITY, error.code);
    }
  }

  /** The common library of assembled templates; empty when the seed has not stored it. */
  async library(): Promise<ExtractedFile[]> {
    try {
      const archive = await this.storage.get(this.templates.bucket, TEMPLATE_LIBRARY_KEY);
      return (await this.read(archive)).files;
    } catch (error) {
      this.logger.warn({ err: (error as Error).message }, 'Template library not read');
      return [];
    }
  }

  /** The variant of a template in a language (its first language when it has no such variant). */
  async variant(
    template: Pick<Template, 'storageKey' | 'languages'>,
    language: TemplateLanguage,
  ): Promise<{ files: ExtractedFile[]; folders: string[]; language: TemplateLanguage }> {
    const archive = await this.storage.get(this.templates.bucket, template.storageKey);
    const content = await this.read(archive);
    const chosen = template.languages.includes(language)
      ? language
      : ((template.languages[0] ?? 'fr') as TemplateLanguage);
    return { ...variantOf(content, template.languages, chosen), language: chosen };
  }

  /**
   * Files of a CV project assembled with the wizard's data: the user's photo (already cropped,
   * JPEG) instead of the sample when given. "not a CV" (422) for any other template.
   */
  async assembleCv(
    template: Pick<Template, 'id' | 'name' | 'storageKey' | 'languages'>,
    language: TemplateLanguage,
    data: CvData,
    photo: Uint8Array | null,
  ): Promise<{ files: ExtractedFile[]; folders: string[] }> {
    const variant = await this.variant(template, language);
    if (!isCvVariant(variant.files)) fail(HttpStatus.UNPROCESSABLE_ENTITY, 'not_a_cv');
    const assembled = assembleVariant(
      variant.files,
      await this.library(),
      {},
      variant.language,
      template.name,
      new Date(),
      { data, templateId: template.id },
    );
    if (!assembled) return fail(HttpStatus.SERVICE_UNAVAILABLE, 'template_library_missing');
    const files =
      photo && data.photo
        ? assembled.map((file) =>
            file.path === CV_PHOTO ? { ...file, bytes: photo, kind: 'BINARY' as const } : file,
          )
        : assembled;
    return { files, folders: variant.folders };
  }

  /** Files of a cover letter project with the wizard's data; "not a CV" (422) for another. */
  async assembleLetter(
    template: Pick<Template, 'id' | 'storageKey' | 'languages'>,
    language: TemplateLanguage,
    data: LetterData,
  ): Promise<{ files: ExtractedFile[]; folders: string[] }> {
    const variant = await this.variant(template, language);
    const files = assembleLetter(variant.files, data, variant.language, template.id);
    if (!files) return fail(HttpStatus.UNPROCESSABLE_ENTITY, 'not_a_cv');
    return { files, folders: variant.folders };
  }
}
