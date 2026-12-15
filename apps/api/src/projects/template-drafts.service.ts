import { Prisma, type TemplateDraft as DraftRow } from '@integris/db';
import {
  cvDataSchema,
  DRAFT_PHOTO_HEIGHT,
  DRAFT_PHOTO_MAX_BYTES,
  DRAFT_PHOTO_WIDTH,
  PROJECTS_BUCKET,
  TEMPLATE_DRAFT_DAYS,
  type TemplateDraft,
  type TemplateDraftInput,
  templateDraftInputSchema,
  type TemplateLanguage,
  wizardDataSchema,
} from '@integris/shared';
import {
  HttpStatus,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { ApiError } from '../common/api-error.js';
import { ApiConfig } from '../config/api-config.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { RedisService } from '../redis/redis.service.js';
import { StorageService } from '../storage/storage.service.js';
import { checkContent } from './file-content.js';
import { jpegSize } from './jpeg-size.js';
import { TemplatesService } from './templates.service.js';

const PURGE_MS = 6 * 3600_000;
const DAY_MS = 86_400_000;

const photoKeyOf = (draftId: string) => `drafts/${draftId}/photo.jpg`;

/**
 * Drafts of the wizard v2 (docs/spec.md, "Lot Perfectionnement V1", point 3 bis): one per account
 * and template, saved as the user types, so the user resumes later on any device. Deleted when
 * the project is created, on "Recommencer", or after 30 days without a change.
 */
@Injectable()
export class TemplateDraftsService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(TemplateDraftsService.name);
  private timer?: NodeJS.Timeout;

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly templates: TemplatesService,
    private readonly redis: RedisService,
    private readonly config: ApiConfig,
  ) {}

  onApplicationBootstrap(): void {
    if (this.config.env.NODE_ENV === 'test') return;
    this.timer = setInterval(() => void this.run(), PURGE_MS);
    this.timer.unref();
    setTimeout(() => void this.run(), 60_000).unref();
  }

  onModuleDestroy(): void {
    clearInterval(this.timer);
  }

  private async run(): Promise<void> {
    try {
      const lock = await this.redis.client.set('lock:draft-purge', '1', 'PX', PURGE_MS, 'NX');
      if (lock !== 'OK') return;
      const purged = await this.purge();
      if (purged) this.logger.log({ purged }, 'Old drafts purged');
    } catch (error) {
      this.logger.error({ err: (error as Error).message }, 'Draft purge failed');
    }
  }

  /** Deletes the drafts unchanged for 30 days, with their photos. */
  async purge(now = new Date()): Promise<number> {
    await this.purgeOrphanPhotos();
    const old = await this.prisma.client.templateDraft.findMany({
      where: { updatedAt: { lt: new Date(now.getTime() - TEMPLATE_DRAFT_DAYS * DAY_MS) } },
      select: { id: true, photoKey: true },
      take: 500,
    });
    if (!old.length) return 0;
    await this.prisma.client.templateDraft.deleteMany({
      where: { id: { in: old.map((draft) => draft.id) } },
    });
    const photos = old.flatMap((draft) => (draft.photoKey ? [draft.photoKey] : []));
    if (photos.length) await this.storage.deleteKeys(PROJECTS_BUCKET, photos);
    return old.length;
  }

  /**
   * Photos whose draft is gone (its account or its template was deleted, the rows cascading):
   * deleted too.
   */
  private async purgeOrphanPhotos(): Promise<void> {
    const keys = await this.storage.listKeys(PROJECTS_BUCKET, 'drafts/');
    const ids = [...new Set(keys.map((key) => key.split('/')[1]!))];
    if (!ids.length) return;
    const kept = new Set(
      (
        await this.prisma.client.templateDraft.findMany({
          where: { id: { in: ids } },
          select: { id: true },
        })
      ).map((draft) => draft.id),
    );
    const orphans = keys.filter((key) => !kept.has(key.split('/')[1]!));
    if (orphans.length) await this.storage.deleteKeys(PROJECTS_BUCKET, orphans);
  }

  private view(row: DraftRow): TemplateDraft {
    const data = wizardDataSchema.safeParse(row.data);
    return {
      templateId: row.templateId,
      language: row.language as TemplateLanguage,
      step: row.step,
      data: data.success ? data.data : cvDataSchema.parse({}),
      hasPhoto: row.photoKey !== null,
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  /** Drafts of a user, for "Reprendre mon CV" (or "ma lettre") in the gallery. */
  async list(userId: string): Promise<{ templateId: string; updatedAt: string }[]> {
    const rows = await this.prisma.client.templateDraft.findMany({
      where: { userId },
      select: { templateId: true, updatedAt: true },
      orderBy: { updatedAt: 'desc' },
    });
    return rows.map((row) => ({
      templateId: row.templateId,
      updatedAt: row.updatedAt.toISOString(),
    }));
  }

  async get(userId: string, templateId: string): Promise<TemplateDraft | null> {
    await this.templates.visible(userId, templateId);
    const row = await this.prisma.client.templateDraft.findUnique({
      where: { userId_templateId: { userId, templateId } },
    });
    return row ? this.view(row) : null;
  }

  async save(
    userId: string,
    templateId: string,
    input: TemplateDraftInput,
  ): Promise<TemplateDraft> {
    await this.templates.visible(userId, templateId);
    const draft = templateDraftInputSchema.parse(input);
    const data = draft.data as Prisma.InputJsonObject;
    const row = await this.prisma.client.templateDraft.upsert({
      where: { userId_templateId: { userId, templateId } },
      create: { userId, templateId, language: draft.language, step: draft.step, data },
      update: { language: draft.language, step: draft.step, data },
    });
    return this.view(row);
  }

  /** The photo cropped in the browser (JPEG, 10 MB at most): checked like any upload. */
  async savePhoto(userId: string, templateId: string, bytes: Uint8Array): Promise<TemplateDraft> {
    await this.templates.visible(userId, templateId);
    if (bytes.length > DRAFT_PHOTO_MAX_BYTES)
      throw new ApiError(HttpStatus.PAYLOAD_TOO_LARGE, 'file_too_large');
    const check = checkContent('.jpg', bytes);
    if (!check.ok) throw new ApiError(HttpStatus.UNPROCESSABLE_ENTITY, check.reason);
    // The browser crops every photo to 600 × 800: any other size did not come from the wizard.
    const size = jpegSize(bytes);
    if (size?.width !== DRAFT_PHOTO_WIDTH || size.height !== DRAFT_PHOTO_HEIGHT)
      throw new ApiError(HttpStatus.UNPROCESSABLE_ENTITY, 'type_mismatch');
    const row = await this.prisma.client.templateDraft.upsert({
      where: { userId_templateId: { userId, templateId } },
      create: {
        userId,
        templateId,
        language: 'fr',
        data: cvDataSchema.parse({}) as Prisma.InputJsonObject,
      },
      update: {},
    });
    const key = photoKeyOf(row.id);
    await this.storage.put(PROJECTS_BUCKET, key, bytes);
    return this.view(
      await this.prisma.client.templateDraft.update({
        where: { id: row.id },
        data: { photoKey: key },
      }),
    );
  }

  /** The photo of a user's draft, or null. */
  async photoOf(userId: string, templateId: string): Promise<Uint8Array | null> {
    const row = await this.prisma.client.templateDraft.findUnique({
      where: { userId_templateId: { userId, templateId } },
      select: { photoKey: true },
    });
    if (!row?.photoKey) return null;
    try {
      return await this.storage.get(PROJECTS_BUCKET, row.photoKey);
    } catch {
      return null;
    }
  }

  /** "Recommencer", or the project was created: the draft and its photo are deleted. */
  async remove(userId: string, templateId: string): Promise<void> {
    const row = await this.prisma.client.templateDraft.findUnique({
      where: { userId_templateId: { userId, templateId } },
    });
    if (!row) return;
    await this.prisma.client.templateDraft.delete({ where: { id: row.id } });
    if (row.photoKey) {
      await this.storage.deleteKeys(PROJECTS_BUCKET, [row.photoKey]).catch(() => undefined);
    }
  }
}
