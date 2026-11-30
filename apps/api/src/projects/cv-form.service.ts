import { type ProjectFile } from '@integris/db';
import {
  CV_DATA_FILE,
  CV_PHOTO,
  CV_SAMPLE_PHOTO,
  CV_SAMPLES_FILE,
  CV_SECTIONS,
  type CvData,
  type CvDataReading,
  type CvForm,
  type CvLayout,
  cvSectionsOf,
  type CvSection,
  PROJECTS_BUCKET,
  readCvData,
  readCvSamples,
  readStyleMeta,
  type TemplateLanguage,
  writeCvData,
} from '@integris/shared';
import { HttpStatus, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { StorageService } from '../storage/storage.service.js';
import { FilesService } from './files.service.js';
import { fail, ProjectsService } from './projects.service.js';
import { TemplateFilesService } from './template-files.service.js';
import type { ExtractedFile } from './zip-import.js';

const decoder = new TextDecoder();
const encoder = new TextEncoder();

/** Sources of a project sent to a preview, at most. */
const PREVIEW_MAX_BYTES = 20 * 1024 * 1024;

/**
 * The wizard v2 reopened from a CV project (docs/spec.md, "Lot Perfectionnement V1", point 3 bis):
 * it reads cv-donnees.tex back and only ever writes that file, through the collaborative sync like
 * an editor; main.tex and the style keep the user's layout changes. A file edited by hand since
 * the form wrote it is only replaced after a confirmation.
 */
@Injectable()
export class CvFormService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly projects: ProjectsService,
    private readonly files: FilesService,
    private readonly templateFiles: TemplateFilesService,
  ) {}

  private async rows(projectId: string): Promise<ProjectFile[]> {
    return this.prisma.client.projectFile.findMany({ where: { projectId } });
  }

  private async text(projectId: string, rows: ProjectFile[], path: string): Promise<string | null> {
    const row = rows.find((file) => file.path === path && file.kind === 'TEXT');
    return row ? decoder.decode(await this.files.storedText(projectId, row.id)) : null;
  }

  /** The data file read back, with the layout of main.tex (null when main.tex lost it). */
  private async reading(projectId: string, mainFile: string) {
    const rows = await this.rows(projectId);
    const data = await this.text(projectId, rows, CV_DATA_FILE);
    if (data === null) return fail(HttpStatus.NOT_FOUND, 'data_file_missing');
    const samples = readCvSamples((await this.text(projectId, rows, CV_SAMPLES_FILE)) ?? '');
    const main = (await this.text(projectId, rows, mainFile)) ?? '';
    const layout = readStyleMeta(main)?.cv ?? null;
    return { rows, text: data, samples, layout, reading: readCvData(data, samples) };
  }

  private view(reading: CvDataReading, layout: CvLayout | null): CvForm {
    return {
      status: reading.status,
      language: reading.header?.language ?? 'fr',
      templateId: reading.header?.template ?? null,
      data: reading.data,
      pending: reading.pending,
      fingerprint: reading.fingerprint,
      sections: offeredSections(layout, reading.data),
      ats: layout?.ats ?? false,
    };
  }

  /** The form of a CV project, for its owner and editors. */
  async get(userId: string, projectId: string): Promise<CvForm> {
    const { project } = await this.projects.require(userId, projectId, 'edit');
    const { reading, layout } = await this.reading(project.id, project.mainFilePath);
    return this.view(reading, layout);
  }

  /** Samples left in a CV project, shown before a download; any role on the project reads. */
  async pending(userId: string, projectId: string): Promise<CvForm['pending']> {
    const { project } = await this.projects.access(userId, projectId);
    const rows = await this.rows(project.id);
    const data = await this.text(project.id, rows, CV_DATA_FILE);
    if (data === null) return [];
    const samples = readCvSamples((await this.text(project.id, rows, CV_SAMPLES_FILE)) ?? '');
    return readCvData(data, samples).pending;
  }

  /**
   * Writes the form's data into cv-donnees.tex. `fingerprint` is the file's as the form read it:
   * a file changed since then, or edited by hand, needs `confirm`.
   */
  async save(
    userId: string,
    projectId: string,
    input: { data: CvData; fingerprint: string; confirm: boolean },
  ): Promise<CvForm> {
    const { project } = await this.projects.require(userId, projectId, 'edit');
    const current = await this.reading(project.id, project.mainFilePath);
    const changed =
      current.reading.fingerprint !== input.fingerprint || current.reading.status !== 'intact';
    if (changed && !input.confirm) fail(HttpStatus.CONFLICT, 'data_file_modified');
    const text = this.write(current, input.data);
    if (input.data.photo && !current.rows.some((file) => file.path === CV_PHOTO)) {
      // The photo was removed from the project: the sample comes back with the box ticked.
      const sample = (await this.templateFiles.library()).find(
        (file) => file.path === CV_SAMPLE_PHOTO,
      );
      if (sample) await this.files.upload(userId, project.id, CV_PHOTO, sample.bytes, true);
    }
    await this.files.upload(userId, project.id, CV_DATA_FILE, encoder.encode(text), true);
    const saved = readCvData(text, current.samples);
    return this.view(saved, current.layout);
  }

  private write(current: Awaited<ReturnType<CvFormService['reading']>>, data: CvData): string {
    const header = current.reading.header ?? { language: 'fr' as TemplateLanguage };
    return writeCvData({
      data,
      header,
      offered: offeredSections(current.layout, current.reading.data),
      samples: current.samples,
    });
  }

  /**
   * The project's files with cv-donnees.tex written from the form, for a preview: main.tex and the
   * style as the user left them.
   */
  async previewSources(
    userId: string,
    projectId: string,
    data: CvData,
  ): Promise<{
    files: ExtractedFile[];
    mainFile: string;
    language: TemplateLanguage;
    templateId: string;
  }> {
    const { project } = await this.projects.require(userId, projectId, 'edit');
    const current = await this.reading(project.id, project.mainFilePath);
    // Only a CV whose main.tex keeps its layout: no free compilation of any project.
    if (!current.layout) fail(HttpStatus.UNPROCESSABLE_ENTITY, 'not_a_cv');
    const size = current.rows.reduce((sum, file) => sum + file.sizeBytes, 0);
    if (size > PREVIEW_MAX_BYTES) fail(HttpStatus.PAYLOAD_TOO_LARGE, 'preview_unavailable');
    const text = this.write(current, data);
    const files: ExtractedFile[] = await Promise.all(
      current.rows.map(async (file) => ({
        path: file.path,
        kind: file.kind,
        bytes:
          file.path === CV_DATA_FILE
            ? encoder.encode(text)
            : file.storageKey
              ? await this.storage.get(PROJECTS_BUCKET, file.storageKey)
              : new Uint8Array(),
      })),
    );
    return {
      files,
      mainFile: project.mainFilePath,
      language: current.reading.header?.language ?? 'fr',
      templateId: project.templateId ?? project.id,
    };
  }
}

/** Sections the form offers: the layout's, else every section the file shows or could show. */
function offeredSections(layout: CvLayout | null, data: CvData): CvSection[] {
  if (layout) return [...cvSectionsOf(layout.sample)];
  const shown = new Set(data.sections ?? []);
  return CV_SECTIONS.filter((id) => id !== 'publications' || shown.has(id));
}
