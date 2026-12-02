import type { LegalInfo } from '@integris/shared';
import { Controller, Get, Header } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ApiConfig } from '../config/api-config.js';

/**
 * Public identity of Integris Cloud for the legal pages (step 15), from the invoices settings, and
 * the values still to be given (null: "à compléter" and the "provisional" banner).
 */
@ApiTags('legal')
@Controller('legal')
export class LegalController {
  constructor(private readonly config: ApiConfig) {}

  @Get('info')
  @Header('Cache-Control', 'public, max-age=300')
  info(): LegalInfo {
    const env = this.config.env;
    return {
      companyName: env.BILLING_COMPANY_NAME ?? null,
      rccm: env.BILLING_RCCM ?? null,
      ifu: env.BILLING_IFU ?? null,
      address: env.BILLING_ADDRESS ?? null,
      email: env.BILLING_SUPPORT_EMAIL ?? null,
      publicationDirector: env.LEGAL_PUBLICATION_DIRECTOR ?? null,
      privacyContact: env.LEGAL_PRIVACY_CONTACT ?? null,
      hostingProvider: env.LEGAL_HOSTING_PROVIDER ?? null,
      retentionAccounts: env.LEGAL_RETENTION_ACCOUNTS ?? null,
      retentionLogs: env.LEGAL_RETENTION_LOGS ?? null,
      retentionBilling: env.LEGAL_RETENTION_BILLING ?? null,
      cilDeclaration: env.LEGAL_CIL_DECLARATION ?? null,
    };
  }
}
