import type { LegalInfo } from '@integris/shared';
import { Controller, Get, Header } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ApiConfig } from '../config/api-config.js';

/** Public identity of Integris Cloud for the legal pages (step 15), from the receipts settings. */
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
    };
  }
}
