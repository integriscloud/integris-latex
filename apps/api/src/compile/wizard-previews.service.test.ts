import { wizardPreviewArchiveKey, wizardPreviewKey } from '@integris/shared';
import { Queue } from 'bullmq';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import type { ApiConfig } from '../config/api-config.js';
import type { TemplateDraftsService } from '../projects/template-drafts.service.js';
import type { TemplateFilesService } from '../projects/template-files.service.js';
import type { TemplatesService } from '../projects/templates.service.js';
import { RedisService } from '../redis/redis.service.js';
import type { StorageService } from '../storage/storage.service.js';
import { testEnv } from '../test/auth-app.js';
import { FakeStorage } from '../test/fake-projects-db.js';
import { sourcesFingerprint, WizardPreviewsService } from './wizard-previews.service.js';

const encoder = new TextEncoder();
const sources = (text: string) => [
  {
    path: 'main.tex',
    bytes: encoder.encode(`\\documentclass{article}${text}`),
    kind: 'TEXT' as const,
  },
];

describe('on-demand previews of the wizard v2', () => {
  const env = testEnv({ WIZARD_PREVIEWS_PER_HOUR: '3', WIZARD_PREVIEWS_IN_FLIGHT: '1' });
  const config = { env } as ApiConfig;
  const redis = new RedisService(config);
  const storage = new FakeStorage();
  const service = new WizardPreviewsService(
    config,
    redis,
    storage as unknown as StorageService,
    {} as TemplatesService,
    {} as TemplateFilesService,
    {} as TemplateDraftsService,
  );
  const queue = new Queue('wizard-preview', { connection: { url: env.REDIS_URL } });

  const ended = (hash: string, key = wizardPreviewKey(hash)) => ({
    previews: { fr: { pages: [key], width: 600, height: 849 } },
    failures: {},
  });

  beforeEach(async () => {
    await redis.client.flushdb();
    storage.objects.clear();
  });

  afterAll(async () => {
    await queue.obliterate({ force: true });
    await queue.close();
    await service.onModuleDestroy();
    await redis.onModuleDestroy();
  });

  it('queues a preview of the sources in its own queue, archive first', async () => {
    const files = sources('A');
    const hash = sourcesFingerprint(files);
    expect(await service.request('u1', 'tpl1', 'fr', files)).toEqual({ state: 'pending', hash });
    const job = await queue.getJob(`wp-${hash}`);
    expect(job?.name).toBe('wizard-preview');
    expect(job?.data.variants).toEqual([
      {
        language: 'fr',
        folder: '-',
        mainFile: 'main.tex',
        pages: [1],
        outputKeys: [wizardPreviewKey(hash)],
        seconds: 30,
      },
    ]);
    expect(storage.objects.has(`projects/${wizardPreviewArchiveKey(hash)}`)).toBe(true);
    // The same sources again: the same job, no new slot nor count.
    expect(await service.request('u1', 'tpl1', 'fr', files)).toEqual({ state: 'pending', hash });
  });

  it('makes one preview at a time per user, then frees the slot when it ends', async () => {
    const first = sources('B');
    const hash = sourcesFingerprint(first);
    await service.request('u2', 'tpl1', 'fr', first);
    await expect(service.request('u2', 'tpl1', 'fr', sources('C'))).rejects.toMatchObject({
      response: { code: 'preview_busy' },
    });
    // Another user is not held back.
    await service.request('u3', 'tpl1', 'fr', sources('C'));
    await service.finish(`wp-${hash}`, ended(hash));
    expect(await service.state(hash)).toMatchObject({ state: 'ready', width: 600, height: 849 });
    expect(storage.objects.has(`projects/${wizardPreviewArchiveKey(hash)}`)).toBe(false);
    expect((await service.request('u2', 'tpl1', 'fr', sources('C'))).state).toBe('pending');
  });

  it('serves a cached preview at once, without counting it', async () => {
    const files = sources('D');
    const hash = sourcesFingerprint(files);
    await service.request('u4', 'tpl1', 'fr', files);
    await service.finish(`wp-${hash}`, ended(hash));
    for (let round = 0; round < 5; round += 1) {
      const state = await service.request('u4', 'tpl1', 'fr', files);
      expect(state.state).toBe('ready');
      if (state.state === 'ready') expect(state.url).toMatch(/\/preview\/.+\/preview\.jpg$/);
    }
    expect(await redis.client.get('rl:wizard-preview:u4')).toBe('1');
  });

  it('refuses previews over the hourly limit', async () => {
    for (const text of ['E', 'F', 'G']) {
      const files = sources(text);
      await service.request('u5', 'tpl1', 'fr', files);
      await service.finish(`wp-${sourcesFingerprint(files)}`, ended(sourcesFingerprint(files)));
    }
    await expect(service.request('u5', 'tpl1', 'fr', sources('H'))).rejects.toMatchObject({
      response: { code: 'rate_limited' },
    });
    // The refused preview kept no slot.
    expect(Number(await redis.client.get('wp:inflight:u5'))).toBe(0);
  });

  it('keeps an image only under the key the API chose', async () => {
    const files = sources('I');
    const hash = sourcesFingerprint(files);
    await service.request('u6', 'tpl1', 'fr', files);
    await service.finish(`wp-${hash}`, ended(hash, 'template-previews/other/x.jpg'));
    expect((await service.state(hash)).state).not.toBe('ready');
    expect(await service.state('not-a-hash')).toEqual({ state: 'failed', hash: 'not-a-hash' });
  });
});
