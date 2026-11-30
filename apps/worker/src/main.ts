import './load-env.js';
import {
  COMPILE_QUEUE,
  parseEnv,
  TEMPLATE_PREVIEW_JOB,
  WIZARD_PREVIEW_QUEUE,
  workerEnvSchema,
} from '@integris/shared';
import { type Job, Worker } from 'bullmq';
import { hostname } from 'node:os';
import { pino } from 'pino';
import { createCompileProcessor } from './compile.js';
import { removeLeftoverSandboxes, runSandbox } from './sandbox.js';
import { WorkerStorage } from './storage.js';
import { templatePreview } from './template-preview.js';

// Workers only reach Redis and MinIO: load-env.ts copies nothing else from .env.
const env = parseEnv(workerEnvSchema, process.env);
const logger = pino({ name: 'worker', level: env.NODE_ENV === 'production' ? 'info' : 'debug' });
const storage = new WorkerStorage(env);

const workerName = env.WORKER_NAME ?? hostname();
const removed = await removeLeftoverSandboxes(workerName);
if (removed) logger.warn({ removed }, 'removed sandboxes left by a previous run');

const deps = { env, storage, runSandbox, logger, workerName };
const compileJob = createCompileProcessor(deps);

// Template previews of the gallery share the compile queue, behind every compilation: the worker's
// Redis user reaches no other queue.
const worker = new Worker(
  COMPILE_QUEUE,
  (job: Job) =>
    job.name === TEMPLATE_PREVIEW_JOB
      ? templatePreview(deps, job.id ?? '', job.data)
      : compileJob(job),
  {
    connection: { url: env.REDIS_URL, maxRetriesPerRequest: null },
    concurrency: env.COMPILE_CONCURRENCY,
    // A compilation takes at most a few minutes; the lock is renewed while it runs.
    lockDuration: 60_000,
  },
);

// On-demand previews of the wizard v2: a queue of their own, so they never wait behind nor delay
// the compilations; same sandbox and same checks as the gallery's previews.
const previews = new Worker(
  WIZARD_PREVIEW_QUEUE,
  (job: Job) => templatePreview(deps, job.id ?? '', job.data),
  {
    connection: { url: env.REDIS_URL, maxRetriesPerRequest: null },
    concurrency: env.WIZARD_PREVIEW_CONCURRENCY,
    lockDuration: 60_000,
  },
);

for (const [queue, item] of [
  [COMPILE_QUEUE, worker],
  [WIZARD_PREVIEW_QUEUE, previews],
] as const) {
  item.on('ready', () => logger.info({ queue }, 'worker connected to Redis'));
  // Job data holds presigned URLs: only ids are logged.
  item.on('failed', (job, error) =>
    logger.warn({ queue, jobId: job?.id, err: error.message }, 'job failed'),
  );
  item.on('error', (error) => logger.error({ queue, err: error.message }, 'worker error'));
}

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    logger.info({ signal }, 'worker stopping');
    void Promise.all([worker.close(), previews.close()]).then(() => {
      storage.destroy();
      process.exit(0);
    });
  });
}
