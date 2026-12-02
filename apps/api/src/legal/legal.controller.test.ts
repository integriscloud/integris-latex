import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, it } from 'vitest';
import { ApiConfig } from '../config/api-config.js';
import { LegalController } from './legal.controller.js';

describe('GET /api/legal/info', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [LegalController],
      providers: [
        {
          provide: ApiConfig,
          useValue: {
            env: {
              BILLING_COMPANY_NAME: 'Integris Cloud SARL',
              BILLING_RCCM: 'BF-OUA-2020-B-0001',
              BILLING_SUPPORT_EMAIL: 'facturation@integriscloud.com',
            },
          },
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

  it('gives the configured identity of Integris Cloud, null for what is missing', async () => {
    await request(app.getHttpServer()).get('/api/legal/info').expect(200, {
      companyName: 'Integris Cloud SARL',
      rccm: 'BF-OUA-2020-B-0001',
      ifu: null,
      address: null,
      email: 'facturation@integriscloud.com',
      publicationDirector: null,
      privacyContact: null,
      hostingProvider: null,
      retentionAccounts: null,
      retentionLogs: null,
      retentionBilling: null,
      cilDeclaration: null,
    });
  });
});
