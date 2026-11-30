import {
  BACKUP_MAX_AGE_HOURS,
  BACKUP_STATUS_KEY,
  COMPILE_QUEUE,
  OPS_BUCKET,
  PROJECTS_BUCKET,
  WIZARD_PREVIEW_QUEUE,
} from '@integris/shared';
import { Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { Queue } from 'bullmq';
import { ApiConfig } from '../config/api-config.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { RedisService } from '../redis/redis.service.js';
import { StorageService } from '../storage/storage.service.js';

/** Result of the readiness probe: booleans and a count only, never an error message. */
export interface Readiness {
  status: 'ok' | 'degraded';
  database: boolean;
  redis: boolean;
  storage: boolean;
  // Compilation servers with a worker connected to the compilation queues.
  workers: number;
}

/** Last nightly backup of the data server, as written by deploy/backup/backup.sh. */
export interface BackupHealth {
  status: 'ok' | 'missing';
  finishedAt: string | null;
}

/** A probe answered within this delay, or counts as down. */
const PROBE_TIMEOUT_MS = 3000;
/** Probes are public (Uptime Kuma): one real check every few seconds at most. */
const CACHE_MS = 5000;

function withTimeout<T>(promise: Promise<T>): Promise<T> {
  return Promise.race([
    promise,
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error('timeout')), PROBE_TIMEOUT_MS).unref(),
    ),
  ]);
}

/**
 * Readiness of the API and of what it depends on (step 15, docs/spec.md "Mise en production"):
 * PostgreSQL, Redis, MinIO with the API's own key, and the compilation workers seen by BullMQ.
 */
@Injectable()
export class ReadinessService implements OnModuleDestroy {
  private readonly logger = new Logger(ReadinessService.name);
  private readonly queues: Queue[];
  private cached: { at: number; value: Promise<Readiness> } | null = null;
  private cachedBackup: { at: number; value: Promise<BackupHealth> } | null = null;

  constructor(
    config: ApiConfig,
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly storage: StorageService,
  ) {
    const connection = { url: config.env.REDIS_URL, maxRetriesPerRequest: null };
    this.queues = [COMPILE_QUEUE, WIZARD_PREVIEW_QUEUE].map((name) => {
      const queue = new Queue(name, { connection });
      queue.on('error', (error) => this.logger.warn({ err: error.message }, 'Queue error'));
      return queue;
    });
  }

  check(): Promise<Readiness> {
    const now = Date.now();
    if (!this.cached || now - this.cached.at > CACHE_MS) {
      this.cached = { at: now, value: this.probe() };
    }
    return this.cached.value;
  }

  private async probe(): Promise<Readiness> {
    const passes = async (check: () => Promise<unknown>, name: string): Promise<boolean> => {
      try {
        await withTimeout(check());
        return true;
      } catch (error) {
        this.logger.warn({ err: (error as Error).message }, `readiness: ${name} down`);
        return false;
      }
    };
    const [database, redis, storage, workers] = await Promise.all([
      passes(() => this.prisma.client.$queryRaw`SELECT 1`, 'database'),
      passes(() => this.redis.client.ping(), 'redis'),
      passes(() => this.storage.listed(PROJECTS_BUCKET, '.readiness'), 'storage'),
      this.workerCount(),
    ]);
    const ok = database && redis && storage && workers > 0;
    return { status: ok ? 'ok' : 'degraded', database, redis, storage, workers };
  }

  /**
   * Freshness of the backups (step 15): the data server cannot reach the monitoring, so its
   * backup script leaves its result in MinIO and the monitoring asks the API.
   */
  backup(): Promise<BackupHealth> {
    const now = Date.now();
    // One MinIO read a minute at most, whatever the number of probes.
    if (!this.cachedBackup || now - this.cachedBackup.at > 60_000) {
      this.cachedBackup = { at: now, value: this.readBackup() };
    }
    return this.cachedBackup.value;
  }

  private async readBackup(): Promise<BackupHealth> {
    try {
      const raw = await withTimeout(this.storage.get(OPS_BUCKET, BACKUP_STATUS_KEY));
      const status = JSON.parse(Buffer.from(raw).toString('utf8')) as {
        ok?: unknown;
        finishedAt?: unknown;
      };
      const finishedAt =
        typeof status.finishedAt === 'string' ? new Date(status.finishedAt) : new Date(NaN);
      if (status.ok !== true || Number.isNaN(finishedAt.getTime())) {
        return { status: 'missing', finishedAt: null };
      }
      const fresh = Date.now() - finishedAt.getTime() < BACKUP_MAX_AGE_HOURS * 3_600_000;
      return { status: fresh ? 'ok' : 'missing', finishedAt: finishedAt.toISOString() };
    } catch (error) {
      this.logger.warn({ err: (error as Error).message }, 'backup status unreadable');
      return { status: 'missing', finishedAt: null };
    }
  }

  /** Compilation servers whose worker listens to the queues, told apart by their address. */
  private async workerCount(): Promise<number> {
    try {
      const lists = await withTimeout(Promise.all(this.queues.map((queue) => queue.getWorkers())));
      const addresses = new Set(
        lists.flat().map((worker) => String(worker.addr ?? '').replace(/:\d+$/, '')),
      );
      return addresses.size;
    } catch (error) {
      this.logger.warn({ err: (error as Error).message }, 'readiness: workers unknown');
      return 0;
    }
  }

  async onModuleDestroy(): Promise<void> {
    await Promise.all(this.queues.map((queue) => queue.close()));
  }
}
