import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { FilesService } from './files.service.js';
import { OwnerLockService } from './owner-lock.service.js';
import { PlanLimitsService } from './plan-limits.service.js';
import { ProjectAuditService } from './project-audit.service.js';
import { ProjectEventsService } from './project-events.service.js';
import {
  ProjectsController,
  PublicTemplatesController,
  TemplatesController,
} from './projects.controller.js';
import { ProjectsService } from './projects.service.js';
import { QuotaService } from './quota.service.js';
import { CvFormService } from './cv-form.service.js';
import { CvFormController, TemplateDraftsController } from './wizard.controller.js';
import { TemplateDraftsService } from './template-drafts.service.js';
import { TemplateFilesService } from './template-files.service.js';
import { TemplatesService } from './templates.service.js';
import { TrashPurgeService } from './trash-purge.service.js';
import { UsageAlertsService } from './usage-alerts.service.js';
import { UsageController } from './usage.controller.js';
import { ProjectArchiveService } from './zip-export.js';

@Module({
  imports: [AuthModule],
  controllers: [
    ProjectsController,
    TemplatesController,
    PublicTemplatesController,
    UsageController,
    TemplateDraftsController,
    CvFormController,
  ],
  providers: [
    FilesService,
    OwnerLockService,
    PlanLimitsService,
    ProjectAuditService,
    ProjectEventsService,
    ProjectArchiveService,
    ProjectsService,
    QuotaService,
    CvFormService,
    TemplateDraftsService,
    TemplateFilesService,
    TemplatesService,
    TrashPurgeService,
    UsageAlertsService,
  ],
  exports: [
    ProjectsService,
    CvFormService,
    TemplateDraftsService,
    TemplateFilesService,
    TemplatesService,
    QuotaService,
    ProjectEventsService,
    FilesService,
    ProjectAuditService,
    PlanLimitsService,
    UsageAlertsService,
  ],
})
export class ProjectsModule {}
