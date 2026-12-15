import {
  COMPILE_OUTPUT_BUCKET,
  isLetterData,
  PDF_LINK_SECONDS,
  PROJECTS_BUCKET,
  TEMPLATE_ARCHIVE_URL_SECONDS,
  TEMPLATE_PREVIEW_PREFIX,
  type TemplateLanguage,
  type TemplatePreviewJob,
  templatePreviewResultSchema,
  WIZARD_PREVIEW_ARCHIVES,
  WIZARD_PREVIEW_CACHE_DAYS,
  WIZARD_PREVIEW_SECONDS,
  WIZARD_PREVIEW_JOB,
  WIZARD_PREVIEW_QUEUE,
  wizardPreviewArchiveKey,
  wizardPreviewKey,
  type WizardData,
  type WizardPreviewState,
} from '@integris/shared';
import {
  HttpStatus,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { Queue, QueueEvents } from 'bullmq';
import { zip } from 'fflate';
import { createHash } from 'node:crypto';
import { ApiError } from '../common/api-error.js';
import { consumeLimit } from '../common/rate-limit.js';
import { ApiConfig } from '../config/api-config.js';
import { previewLinkKey, signFileLink } from '../files/file-links.js';
import { fail } from '../projects/projects.service.js';
import { TemplateDraftsService } from '../projects/template-drafts.service.js';
import { TemplateFilesService } from '../projects/template-files.service.js';
import { TemplatesService } from '../projects/templates.service.js';
import type { ExtractedFile } from '../projects/zip-import.js';
import { RedisService } from '../redis/redis.service.js';
import { StorageService } from '../storage/storage.service.js';

/** Sources of a preview, at most (a CV is a few hundred kilobytes; a project may be more). */
export const WIZARD_PREVIEW_MAX_BYTES = 20 * 1024 * 1024;
const PURGE_MS = 6 * 3600_000;
const DAY_SECONDS = 86_400;
/** A preview lost by its worker frees its user's slot after this delay. */
const IN_FLIGHT_SECONDS = 180;

const JOB_PREFIX = 'wp-';
/** Requests of previews per user and per hour, cached or not, before any source is read. */
const REQUESTS_PER_LIMIT = 4;
/** ZIP built off the event loop (fflate's workers). */
const zipAsync = (entries: Record<string, Uint8Array>) =>
  new Promise<Uint8Array>((resolve, reject) =>
    zip(entries, { level: 6 }, (error, data) => (error ? reject(error) : resolve(data))),
  );
const jobIdOf = (hash: string) => `${JOB_PREFIX}${hash}`;
const imageKeyOf = (hash: string) => `wp:image:${hash}`;
const ownerKeyOf = (jobId: string) => `wp:owner:${jobId}`;
const inFlightKeyOf = (userId: string) => `wp:inflight:${userId}`;

/** Fingerprint of a set of files: the same sources give the same preview. */
export function sourcesFingerprint(files: readonly ExtractedFile[]): string {
  const hash = createHash('sha256');
  for (const file of [...files].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))) {
    hash.update(file.path).update('\0').update(String(file.bytes.length)).update('\0');
    hash.update(file.bytes);
  }
  return hash.digest('hex');
}

/**
 * On-demand previews of the wizard v2 (docs/spec.md, "Lot Perfectionnement V1", point 3 bis): the
 * first page of a CV with the user's data, for a custom palette or what the user typed. A queue of
 * its own, the ordinary sandbox, never counted in the compile quota; limited per user (per hour,
 * and one at a time, both set in the configuration); cached by the fingerprint of the sources, a
 * cached preview being free. Images are kept seven days.
 */
@Injectable()
export class WizardPreviewsService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(WizardPreviewsService.name);
  private readonly queue: Queue;
  private events: QueueEvents | null = null;
  private readonly linkKey: Buffer;
  private timer?: NodeJS.Timeout;

  constructor(
    private readonly config: ApiConfig,
    private readonly redis: RedisService,
    private readonly storage: StorageService,
    private readonly templates: TemplatesService,
    private readonly files: TemplateFilesService,
    private readonly drafts: TemplateDraftsService,
  ) {
    this.queue = new Queue(WIZARD_PREVIEW_QUEUE, {
      connection: { url: config.env.REDIS_URL, maxRetriesPerRequest: null },
    });
    this.queue.on('error', (error) => this.logger.error({ err: error.message }, 'Queue error'));
    this.linkKey = previewLinkKey(config.env.AUTH_SECRET);
  }

  onApplicationBootstrap(): void {
    if (this.config.env.NODE_ENV === 'test') return;
    this.events = new QueueEvents(WIZARD_PREVIEW_QUEUE, {
      connection: { url: this.config.env.REDIS_URL, maxRetriesPerRequest: null },
    });
    const run = (task: Promise<void>) =>
      task.catch((error: unknown) =>
        this.logger.error({ err: (error as Error).message }, 'Preview event failed'),
      );
    this.events.on(
      'completed',
      ({ jobId, returnvalue }) => void run(this.finish(jobId, returnvalue)),
    );
    this.events.on('failed', ({ jobId }) => void run(this.finish(jobId, null)));
    this.events.on('error', (error) => this.logger.error({ err: error.message }, 'Events error'));
    this.timer = setInterval(() => void this.purge(), PURGE_MS);
    this.timer.unref();
  }

  async onModuleDestroy(): Promise<void> {
    clearInterval(this.timer);
    await this.events?.close();
    await this.queue.close();
  }

  /**
   * Preview of a CV template with the wizard's data (and the photo of the user's draft), or of a
   * cover letter's.
   */
  async forTemplate(
    userId: string,
    templateId: string,
    language: TemplateLanguage,
    data: WizardData,
  ): Promise<WizardPreviewState> {
    await this.admit(userId);
    const template = await this.templates.visible(userId, templateId);
    if (isLetterData(data)) {
      const { files } = await this.files.assembleLetter(template, language, data);
      return this.request(userId, template.id, language, files);
    }
    const photo = data.photo ? await this.drafts.photoOf(userId, template.id) : null;
    const { files } = await this.files.assembleCv(template, language, data, photo);
    return this.request(userId, template.id, language, files);
  }

  /** Preview of a set of sources: from the cache, being made, or a new job. */
  async request(
    userId: string,
    templateId: string,
    language: TemplateLanguage,
    files: readonly ExtractedFile[],
    mainFile = 'main.tex',
  ): Promise<WizardPreviewState> {
    const hash = sourcesFingerprint(files);
    const known = await this.state(hash);
    if (known.state !== 'failed' || (await this.queue.getJob(jobIdOf(hash)))) return known;

    const entries = Object.fromEntries(files.map((file) => [file.path, file.bytes]));
    const zip = await zipAsync(entries);
    if (zip.length > WIZARD_PREVIEW_MAX_BYTES)
      fail(HttpStatus.PAYLOAD_TOO_LARGE, 'preview_unavailable');

    // One preview at a time per user, then the hourly limit (a refused preview is not counted).
    const client = this.redis.client;
    const inFlight = inFlightKeyOf(userId);
    const running = await client.incr(inFlight);
    await client.expire(inFlight, IN_FLIGHT_SECONDS);
    if (running > this.config.env.WIZARD_PREVIEWS_IN_FLIGHT) {
      await client.decr(inFlight);
      throw new ApiError(HttpStatus.TOO_MANY_REQUESTS, 'preview_busy', 5);
    }
    try {
      await consumeLimit(
        client,
        `rl:wizard-preview:${userId}`,
        this.config.env.WIZARD_PREVIEWS_PER_HOUR,
        3600,
      );
      const archiveKey = wizardPreviewArchiveKey(hash);
      await this.storage.put(PROJECTS_BUCKET, archiveKey, zip);
      const jobId = jobIdOf(hash);
      const job: TemplatePreviewJob = {
        templateId,
        sourceHash: hash,
        archiveUrl: await this.storage.presignGet(
          PROJECTS_BUCKET,
          archiveKey,
          TEMPLATE_ARCHIVE_URL_SECONDS,
        ),
        archiveBytes: zip.length,
        variants: [
          {
            language,
            folder: '-',
            mainFile,
            seconds: WIZARD_PREVIEW_SECONDS,
            pages: [1],
            outputKeys: [wizardPreviewKey(hash)],
          },
        ],
      };
      await client.set(ownerKeyOf(jobId), userId, 'EX', IN_FLIGHT_SECONDS);
      await this.queue.add(WIZARD_PREVIEW_JOB, job, {
        jobId,
        attempts: 1,
        removeOnComplete: { age: 600 },
        removeOnFail: { age: 600 },
      });
    } catch (error) {
      await client.decr(inFlight);
      throw error;
    }
    return { state: 'pending', hash };
  }

  /**
   * A cheap limit on the requests themselves, checked before any source is read or zipped (four
   * times the compiled previews allowed: cached previews and polling stay free).
   */
  async admit(userId: string): Promise<void> {
    await consumeLimit(
      this.redis.client,
      `rl:wizard-preview-request:${userId}`,
      this.config.env.WIZARD_PREVIEWS_PER_HOUR * REQUESTS_PER_LIMIT,
      3600,
    );
  }

  /** State of a preview: ready (signed link), being made, or failed (or unknown). */
  async state(hash: string): Promise<WizardPreviewState> {
    if (!/^[0-9a-f]{64}$/.test(hash)) return { state: 'failed', hash };
    const image = await this.redis.client.get(imageKeyOf(hash));
    if (image) {
      const { width, height } = JSON.parse(image) as { width: number; height: number };
      return { state: 'ready', hash, url: this.link(wizardPreviewKey(hash)), width, height };
    }
    const job = await this.queue.getJob(jobIdOf(hash));
    if (!job) return { state: 'failed', hash };
    const status = await job.getState();
    // An end not seen yet by the events is collected here.
    if (status === 'completed') {
      await this.finish(job.id ?? '', job.returnvalue);
      return this.state(hash);
    }
    return status === 'failed' ? { state: 'failed', hash } : { state: 'pending', hash };
  }

  private link(key: string): string {
    const base = this.config.env.FILES_PUBLIC_URL.replace(/\/+$/, '');
    const expires = Math.floor(Date.now() / 1000) + PDF_LINK_SECONDS;
    return `${base}/preview/${signFileLink(this.linkKey, { key, expires, download: false })}/preview.jpg`;
  }

  /** A job ended: its image is kept (only under the key the API chose), its user's slot freed. */
  async finish(jobId: string, value: unknown): Promise<void> {
    if (!jobId.startsWith(JOB_PREFIX)) return;
    const hash = jobId.slice(JOB_PREFIX.length);
    const client = this.redis.client;
    const owner = await client.getdel(ownerKeyOf(jobId));
    if (owner) {
      const left = await client.decr(inFlightKeyOf(owner));
      if (left < 0) await client.set(inFlightKeyOf(owner), 0, 'EX', IN_FLIGHT_SECONDS);
    }
    await this.storage
      .deleteKeys(PROJECTS_BUCKET, [wizardPreviewArchiveKey(hash)])
      .catch(() => undefined);
    const parsed = templatePreviewResultSchema.safeParse(
      typeof value === 'string' ? safeJson(value) : value,
    );
    if (!parsed.success) return;
    const images = Object.values(parsed.data.previews).find(
      (item) => item?.pages.length === 1 && item.pages[0] === wizardPreviewKey(hash),
    );
    if (!images) {
      const issues = Object.values(parsed.data.failures);
      if (issues.length) this.logger.warn({ hash, failures: issues }, 'Wizard preview failed');
      return;
    }
    await client.set(
      imageKeyOf(hash),
      JSON.stringify({ width: images.width, height: images.height }),
      'EX',
      WIZARD_PREVIEW_CACHE_DAYS * DAY_SECONDS,
    );
  }

  /** Images older than the cache are deleted (their Redis entry has expired too). */
  private async purge(): Promise<void> {
    try {
      const lock = await this.redis.client.set('lock:wizard-previews', '1', 'PX', PURGE_MS, 'NX');
      if (lock !== 'OK') return;
      await this.storage.deleteOlderThan(
        COMPILE_OUTPUT_BUCKET,
        `${TEMPLATE_PREVIEW_PREFIX}wizard/`,
        new Date(Date.now() - WIZARD_PREVIEW_CACHE_DAYS * DAY_SECONDS * 1000),
      );
      // Archives of previews whose end was missed.
      await this.storage.deleteOlderThan(
        PROJECTS_BUCKET,
        WIZARD_PREVIEW_ARCHIVES,
        new Date(Date.now() - DAY_SECONDS * 1000),
      );
    } catch (error) {
      this.logger.error({ err: (error as Error).message }, 'Wizard preview purge failed');
    }
  }
}

function safeJson(value: string): unknown {
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}
