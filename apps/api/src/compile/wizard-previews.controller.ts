import {
  wizardDataSchema,
  wizardPreviewRequestSchema,
  type WizardPreviewState,
} from '@integris/shared';
import { Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { Auth, type AuthContext, AuthGuard } from '../auth/auth.guard.js';
import { ApiZodBody, ZodBody } from '../common/zod-body.js';
import { CvFormService } from '../projects/cv-form.service.js';
import { WizardPreviewsService } from './wizard-previews.service.js';

const projectPreviewSchema = z.object({ data: wizardDataSchema }).strict();

/**
 * On-demand previews of the wizard v2 (docs/spec.md, "Lot Perfectionnement V1", point 3 bis):
 * asked when the user goes to the next step, changes the palette or presses "Actualiser l'aperçu",
 * then followed until the image is ready.
 */
@ApiTags('projects')
@Controller('wizard-previews')
@UseGuards(AuthGuard)
export class WizardPreviewsController {
  constructor(
    private readonly previews: WizardPreviewsService,
    private readonly form: CvFormService,
  ) {}

  /** Preview of a CV or letter template with what the user typed. */
  @Post('templates/:templateId')
  @ApiZodBody(wizardPreviewRequestSchema)
  forTemplate(
    @Auth() auth: AuthContext,
    @Param('templateId') templateId: string,
    @ZodBody(wizardPreviewRequestSchema) body: z.infer<typeof wizardPreviewRequestSchema>,
  ): Promise<WizardPreviewState> {
    return this.previews.forTemplate(auth.user.id, templateId, body.language, body.data);
  }

  /** Preview of a CV or letter project with the form's data, its layout as the user left it. */
  @Post('projects/:projectId')
  @ApiZodBody(projectPreviewSchema)
  async forProject(
    @Auth() auth: AuthContext,
    @Param('projectId') projectId: string,
    @ZodBody(projectPreviewSchema) body: z.infer<typeof projectPreviewSchema>,
  ): Promise<WizardPreviewState> {
    await this.previews.admit(auth.user.id);
    const sources = await this.form.previewSources(auth.user.id, projectId, body.data);
    return this.previews.request(
      auth.user.id,
      sources.templateId,
      sources.language,
      sources.files,
      sources.mainFile,
    );
  }

  /** State of a preview the user asked for (its fingerprint). */
  @Get(':hash')
  state(@Param('hash') hash: string): Promise<WizardPreviewState> {
    return this.previews.state(hash);
  }
}
