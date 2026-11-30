import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { FilesServer } from '../files/files-server.js';
import { ProjectsModule } from '../projects/projects.module.js';
import { CompileQueueService } from './compile-queue.service.js';
import { CompileController } from './compile.controller.js';
import { CompileService } from './compile.service.js';
import { PalettePreviewsService } from './palette-previews.service.js';
import { TemplatePreviewsService } from './template-previews.service.js';
import { WizardPreviewsController } from './wizard-previews.controller.js';
import { WizardPreviewsService } from './wizard-previews.service.js';

@Module({
  imports: [AuthModule, ProjectsModule],
  controllers: [CompileController, WizardPreviewsController],
  providers: [
    CompileQueueService,
    CompileService,
    FilesServer,
    PalettePreviewsService,
    TemplatePreviewsService,
    WizardPreviewsService,
  ],
  exports: [FilesServer, CompileService],
})
export class CompileModule {}
