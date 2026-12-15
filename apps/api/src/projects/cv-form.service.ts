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
  isLetterData,
  LETTER_DATA_FILE,
  LETTER_SAMPLES_FILE,
  type LetterData,
  type LetterForm,
  type LetterPending,
  PROJECTS_BUCKET,
  readCvData,
  readCvSamples,
  readLetterData,
  readLetterSamples,
  readStyleMeta,
  type TemplateLanguage,
  type WizardData,
  type WizardForm,
  writeCvData,
  writeLetterData,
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
 * The wizard v2 reopened from a CV or cover letter project (a letter's data are in
 * lettre-donnees.tex, compared with lettre-exemples.tex; see the letter's methods below).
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

  /** The form of a CV or letter project, for its owner and editors. */
  async get(userId: string, projectId: string): Promise<WizardForm> {
    const { project } = await this.projects.require(userId, projectId, 'edit');
    const letter = await this.letterReading(project.id);
    if (letter) return this.letterView(letter.reading);
    const { reading, layout } = await this.reading(project.id, project.mainFilePath);
    return this.view(reading, layout);
  }

  /** Samples left in a CV or letter project, shown before a download; any role reads. */
  async pending(
    userId: string,
    projectId: string,
  ): Promise<CvForm['pending'] | LetterForm['pending']> {
    const { project } = await this.projects.access(userId, projectId);
    const letter = await this.letterReading(project.id);
    if (letter) return letter.reading.pending;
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
    input: { data: WizardData; fingerprint: string; confirm: boolean },
  ): Promise<WizardForm> {
    const { project } = await this.projects.require(userId, projectId, 'edit');
    const letter = await this.letterReading(project.id);
    if (letter || isLetterData(input.data)) {
      if (!letter || !isLetterData(input.data))
        return fail(HttpStatus.UNPROCESSABLE_ENTITY, 'not_a_cv');
      const changed =
        letter.reading.fingerprint !== input.fingerprint || letter.reading.status !== 'intact';
      if (changed && !input.confirm) fail(HttpStatus.CONFLICT, 'data_file_modified');
      const text = this.writeLetter(letter, input.data);
      await this.files.upload(userId, project.id, LETTER_DATA_FILE, encoder.encode(text), true);
      return this.letterView(readLetterData(text, letter.samples));
    }
    const current = await this.reading(project.id, project.mainFilePath);
    const changed =
      current.reading.fingerprint !== input.fingerprint || current.reading.status !== 'intact';
    if (changed && !input.confirm) fail(HttpStatus.CONFLICT, 'data_file_modified');
    const text = this.write(current, input.data as CvData);
    if ((input.data as CvData).photo && !current.rows.some((file) => file.path === CV_PHOTO)) {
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
    data: WizardData,
  ): Promise<{
    files: ExtractedFile[];
    mainFile: string;
    language: TemplateLanguage;
    templateId: string;
  }> {
    const { project } = await this.projects.require(userId, projectId, 'edit');
    const letter = await this.letterReading(project.id);
    if (letter || isLetterData(data)) {
      // Only a letter's own data: no free compilation of any project.
      if (!letter || !isLetterData(data)) return fail(HttpStatus.UNPROCESSABLE_ENTITY, 'not_a_cv');
      return this.sources(project, letter.rows, LETTER_DATA_FILE, this.writeLetter(letter, data), {
        language: letter.reading.header?.language ?? 'fr',
      });
    }
    const current = await this.reading(project.id, project.mainFilePath);
    // Only a CV whose main.tex keeps its layout: no free compilation of any project.
    if (!current.layout) fail(HttpStatus.UNPROCESSABLE_ENTITY, 'not_a_cv');
    return this.sources(project, current.rows, CV_DATA_FILE, this.write(current, data as CvData), {
      language: current.reading.header?.language ?? 'fr',
    });
  }

  /** A project's files with its data file replaced, for a preview. */
  private async sources(
    project: { id: string; mainFilePath: string; templateId: string | null },
    rows: ProjectFile[],
    dataFile: string,
    text: string,
    { language }: { language: TemplateLanguage },
  ): Promise<{
    files: ExtractedFile[];
    mainFile: string;
    language: TemplateLanguage;
    templateId: string;
  }> {
    const current = { rows };
    const size = current.rows.reduce((sum, file) => sum + file.sizeBytes, 0);
    if (size > PREVIEW_MAX_BYTES) fail(HttpStatus.PAYLOAD_TOO_LARGE, 'preview_unavailable');
    const files: ExtractedFile[] = await Promise.all(
      current.rows.map(async (file) => ({
        path: file.path,
        kind: file.kind,
        bytes:
          file.path === dataFile
            ? encoder.encode(text)
            : file.storageKey
              ? await this.storage.get(PROJECTS_BUCKET, file.storageKey)
              : new Uint8Array(),
      })),
    );
    return {
      files,
      mainFile: project.mainFilePath,
      language,
      templateId: project.templateId ?? project.id,
    };
  }

  // ---------------------------------------------------------------- Cover letters

  /** lettre-donnees.tex read back, or null for a project without it (a CV). */
  private async letterReading(projectId: string) {
    const rows = await this.rows(projectId);
    const text = await this.text(projectId, rows, LETTER_DATA_FILE);
    if (text === null) return null;
    const samples = readLetterSamples(
      (await this.text(projectId, rows, LETTER_SAMPLES_FILE)) ?? '',
    );
    return { rows, samples, reading: readLetterData(text, samples) };
  }

  private letterView(reading: ReturnType<typeof readLetterData>): LetterForm {
    return {
      kind: 'letter',
      status: reading.status,
      language: reading.header?.language ?? 'fr',
      templateId: reading.header?.template ?? null,
      data: reading.data,
      pending: reading.pending satisfies LetterPending[],
      fingerprint: reading.fingerprint,
    };
  }

  private writeLetter(
    current: NonNullable<Awaited<ReturnType<CvFormService['letterReading']>>>,
    data: LetterData,
  ): string {
    return writeLetterData({
      data,
      header: current.reading.header ?? { kind: 'letter', language: 'fr' },
      samples: current.samples,
    });
  }
}

/** Sections the form offers: the layout's, else every section the file shows or could show. */
function offeredSections(layout: CvLayout | null, data: CvData): CvSection[] {
  if (layout) return [...cvSectionsOf(layout.sample)];
  const shown = new Set(data.sections ?? []);
  return CV_SECTIONS.filter((id) => id !== 'publications' || shown.has(id));
}
