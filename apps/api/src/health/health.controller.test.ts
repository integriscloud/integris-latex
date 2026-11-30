import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, it } from 'vitest';
import { HealthController } from './health.controller.js';
import { type BackupHealth, type Readiness, ReadinessService } from './readiness.service.js';

describe('GET /api/health', () => {
  let app: INestApplication;
  let readiness: Readiness;
  let backup: BackupHealth;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [HealthController],
      providers: [
        {
          provide: ReadinessService,
          useValue: { check: async () => readiness, backup: async () => backup },
        },
      ],
    }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('reports the API as up', async () => {
    await request(app.getHttpServer()).get('/api/health').expect(200, { status: 'ok' });
  });

  it('reports readiness with 200 when every dependency answers (step 15)', async () => {
    readiness = { status: 'ok', database: true, redis: true, storage: true, workers: 2 };
    await request(app.getHttpServer())
      .get('/api/health/ready')
      .expect('Cache-Control', 'no-store')
      .expect(200, readiness);
  });

  it('answers 503 when a dependency is down', async () => {
    readiness = { status: 'degraded', database: true, redis: true, storage: true, workers: 0 };
    await request(app.getHttpServer()).get('/api/health/ready').expect(503, readiness);
  });

  it('reports the last backup, 503 when there is none recent', async () => {
    backup = { status: 'ok', finishedAt: '2026-11-30T02:40:00.000Z' };
    await request(app.getHttpServer()).get('/api/health/backup').expect(200, backup);
    backup = { status: 'missing', finishedAt: null };
    await request(app.getHttpServer()).get('/api/health/backup').expect(503, backup);
  });
});
