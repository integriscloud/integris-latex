import {
  type CvForm,
  cvFormSaveSchema,
  type LetterForm,
  type WizardForm,
  DRAFT_PHOTO_MAX_BYTES,
  type TemplateDraft,
  templateDraftInputSchema,
} from '@integris/shared';
import { Controller, Delete, Get, HttpCode, Param, Put, Req, UseGuards } from '@nestjs/common';
import { ApiConsumes, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import type { z } from 'zod';
import { Auth, type AuthContext, AuthGuard } from '../auth/auth.guard.js';
import { readRawBody } from '../common/raw-body.js';
import { ApiZodBody, ZodBody } from '../common/zod-body.js';
import { CvFormService } from './cv-form.service.js';
import { TemplateDraftsService } from './template-drafts.service.js';

/** Drafts of the wizard v2 (docs/spec.md, "Lot Perfectionnement V1", point 3 bis). */
@ApiTags('projects')
@Controller('template-drafts')
@UseGuards(AuthGuard)
export class TemplateDraftsController {
  constructor(private readonly drafts: TemplateDraftsService) {}

  /** The user's drafts, for "Reprendre mon CV". */
  @Get()
  list(@Auth() auth: AuthContext): Promise<{ templateId: string; updatedAt: string }[]> {
    return this.drafts.list(auth.user.id);
  }

  /** The user's draft of a template, or null (wrapped: an empty body is no JSON). */
  @Get(':templateId')
  async get(
    @Auth() auth: AuthContext,
    @Param('templateId') templateId: string,
  ): Promise<{ draft: TemplateDraft | null }> {
    return { draft: await this.drafts.get(auth.user.id, templateId) };
  }

  @Put(':templateId')
  @ApiZodBody(templateDraftInputSchema)
  save(
    @Auth() auth: AuthContext,
    @Param('templateId') templateId: string,
    @ZodBody(templateDraftInputSchema) body: z.infer<typeof templateDraftInputSchema>,
  ): Promise<TemplateDraft> {
    return this.drafts.save(auth.user.id, templateId, body);
  }

  /** The photo cropped in the browser, sent as the raw body (JPEG). */
  @Put(':templateId/photo')
  @ApiConsumes('application/octet-stream')
  async photo(
    @Auth() auth: AuthContext,
    @Param('templateId') templateId: string,
    @Req() request: Request,
  ): Promise<TemplateDraft> {
    const bytes = await readRawBody(
      request,
      'application/octet-stream',
      DRAFT_PHOTO_MAX_BYTES,
      'file_too_large',
    );
    return this.drafts.savePhoto(auth.user.id, templateId, bytes);
  }

  /** "Recommencer": the draft and its photo are deleted. */
  @Delete(':templateId')
  @HttpCode(204)
  async remove(@Auth() auth: AuthContext, @Param('templateId') templateId: string): Promise<void> {
    await this.drafts.remove(auth.user.id, templateId);
  }
}

/** The wizard v2 reopened from a CV or letter project: its data file read back and written. */
@ApiTags('projects')
@Controller('projects')
@UseGuards(AuthGuard)
export class CvFormController {
  constructor(private readonly form: CvFormService) {}

  @Get(':id/form')
  get(@Auth() auth: AuthContext, @Param('id') id: string): Promise<WizardForm> {
    return this.form.get(auth.user.id, id);
  }

  /** Samples left, listed before a download of the PDF. */
  @Get(':id/form/pending')
  async pending(
    @Auth() auth: AuthContext,
    @Param('id') id: string,
  ): Promise<{ pending: CvForm['pending'] | LetterForm['pending'] }> {
    return { pending: await this.form.pending(auth.user.id, id) };
  }

  @Put(':id/form')
  @ApiZodBody(cvFormSaveSchema)
  save(
    @Auth() auth: AuthContext,
    @Param('id') id: string,
    @ZodBody(cvFormSaveSchema) body: z.infer<typeof cvFormSaveSchema>,
  ): Promise<WizardForm> {
    return this.form.save(auth.user.id, id, body);
  }
}
