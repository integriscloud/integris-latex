import { describe, expect, it } from 'vitest';
import type { ApiConfig } from '../config/api-config.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import type { RedisService } from '../redis/redis.service.js';
import type { StorageService } from '../storage/storage.service.js';
import { TemplateDraftsService } from './template-drafts.service.js';
import type { TemplatesService } from './templates.service.js';

const DAY = 86_400_000;

describe('drafts of the wizard v2', () => {
  it('deletes the drafts unchanged for 30 days, with their photos', async () => {
    const now = new Date('2026-12-31T12:00:00Z');
    const drafts = [
      {
        id: 'old',
        photoKey: 'drafts/old/photo.jpg',
        updatedAt: new Date(now.getTime() - 31 * DAY),
      },
      { id: 'older', photoKey: null, updatedAt: new Date(now.getTime() - 90 * DAY) },
      {
        id: 'recent',
        photoKey: 'drafts/recent/photo.jpg',
        updatedAt: new Date(now.getTime() - 29 * DAY),
      },
    ];
    const deletedPhotos: string[] = [];
    const prisma = {
      client: {
        templateDraft: {
          findMany: async ({
            where,
          }: {
            where: { updatedAt?: { lt: Date }; id?: { in: string[] } };
          }) =>
            where.id
              ? drafts.filter((draft) => where.id!.in.includes(draft.id))
              : drafts.filter((draft) => draft.updatedAt < where.updatedAt!.lt),
          deleteMany: async ({ where }: { where: { id: { in: string[] } } }) => {
            for (const id of where.id.in)
              drafts.splice(
                drafts.findIndex((draft) => draft.id === id),
                1,
              );
          },
        },
      },
    } as unknown as PrismaService;
    const storage = {
      listKeys: async () => ['drafts/gone/photo.jpg', 'drafts/recent/photo.jpg'],
      deleteKeys: async (_bucket: string, keys: string[]) => void deletedPhotos.push(...keys),
    } as unknown as StorageService;
    const service = new TemplateDraftsService(
      prisma,
      storage,
      {} as TemplatesService,
      {} as RedisService,
      { env: { NODE_ENV: 'test' } } as ApiConfig,
    );
    expect(await service.purge(now)).toBe(2);
    expect(drafts.map((draft) => draft.id)).toEqual(['recent']);
    expect(deletedPhotos).toEqual(['drafts/gone/photo.jpg', 'drafts/old/photo.jpg']);
    expect(await service.purge(now)).toBe(0);
  });
});
