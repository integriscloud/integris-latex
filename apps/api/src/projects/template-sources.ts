import {
  ASSEMBLED_PATHS,
  assembledBinaries,
  assembleTemplate,
  chosenCvSections,
  type CvData,
  cvSectionsOf,
  LETTER_DATA_FILE,
  LETTER_SAMPLES_FILE,
  type LetterData,
  letterSamplesOf,
  parseTemplateFields,
  readStyleMeta,
  TEMPLATE_FIELDS,
  type TemplateField,
  type TemplateFieldValues,
  type TemplateLanguage,
  fillTemplateFields,
  templateVariantLanguages,
  templateVariantPrefix,
  writeLetterData,
  writeLetterSamples,
} from '@integris/shared';
import { createHash } from 'node:crypto';
import type { ExtractedFile } from './zip-import.js';

// What the gallery and the wizard read in a template archive (docs/spec.md, "Lot
// Perfectionnement V1"): its language variants and the `% @field` markers of its sources.

export const sha256 = (bytes: Uint8Array): string =>
  createHash('sha256').update(bytes).digest('hex');

const decoder = new TextDecoder();
const encoder = new TextEncoder();

/**
 * Languages and wizard fields of a template: two variants when the archive holds only `fr/` and
 * `en/` folders, else one variant at the root in `language` (chosen when it was added).
 */
export function describeTemplateFiles(
  files: readonly ExtractedFile[],
  language: TemplateLanguage,
): { languages: TemplateLanguage[]; fields: TemplateField[] } {
  const found = new Set<TemplateField>();
  for (const file of files) {
    if (file.kind !== 'TEXT' || !file.path.toLowerCase().endsWith('.tex')) continue;
    for (const field of parseTemplateFields(decoder.decode(file.bytes))) found.add(field);
  }
  return {
    languages: templateVariantLanguages(files.map((file) => file.path)) ?? [language],
    fields: TEMPLATE_FIELDS.filter((field) => found.has(field)),
  };
}

const MAIN_FILE = /^[^%\n]*\\documentclass/m;

/**
 * Languages whose variant has no main file: no `.tex` file starting a document
 * (`\documentclass`). Such an archive is refused when a template is added.
 */
export function variantsWithoutMain(
  files: readonly ExtractedFile[],
  languages: readonly TemplateLanguage[],
): TemplateLanguage[] {
  return languages.filter((language) => {
    const prefix = templateVariantPrefix(languages, language);
    return !files.some(
      (file) =>
        file.path.startsWith(prefix) &&
        file.kind === 'TEXT' &&
        file.path.toLowerCase().endsWith('.tex') &&
        MAIN_FILE.test(decoder.decode(file.bytes)),
    );
  });
}

/** The files and empty folders of one variant, with paths relative to its folder. */
export function variantOf(
  content: { files: ExtractedFile[]; folders: string[] },
  languages: readonly string[],
  language: TemplateLanguage,
): { files: ExtractedFile[]; folders: string[] } {
  const prefix = templateVariantPrefix(languages, language);
  const strip = (path: string) => (path.startsWith(prefix) ? path.slice(prefix.length) : null);
  return {
    files: content.files.flatMap((file) => {
      const path = strip(file.path);
      return path ? [{ ...file, path }] : [];
    }),
    folders: content.folders.flatMap((folder) => {
      const path = strip(folder);
      return path ? [path] : [];
    }),
  };
}

/** The wizard's values put in every `.tex` file (escaped; empty values keep the samples). */
export function fillFields(files: ExtractedFile[], values: TemplateFieldValues): ExtractedFile[] {
  return files.map((file) => {
    if (file.kind !== 'TEXT' || !file.path.toLowerCase().endsWith('.tex')) return file;
    const text = decoder.decode(file.bytes);
    const filled = fillTemplateFields(text, values);
    return filled === text ? file : { ...file, bytes: encoder.encode(filled) };
  });
}

/**
 * A project of an assembled template rebuilt with the wizard's choices (docs/spec.md, "Lot
 * Perfectionnement V1", point 7): the template's style files, kept as they are, then the main file,
 * the profile and the texts of the chosen domain written again from the common library. Null for
 * a template written by hand, whose fields are filled in place (fillFields).
 */
export function assembleVariant(
  files: readonly ExtractedFile[],
  library: readonly ExtractedFile[],
  values: TemplateFieldValues,
  language: TemplateLanguage,
  templateName: string,
  now = new Date(),
  /** A CV filled in with the wizard v2, and the template it comes from (cv-donnees.tex). */
  cv: { data?: CvData; templateId?: string } = {},
): ExtractedFile[] | null {
  const main = files.find((file) => file.path === 'main.tex');
  const meta = main ? readStyleMeta(decoder.decode(main.bytes)) : null;
  if (!meta || !library.length) return null;
  const kept = files.filter((file) => !ASSEMBLED_PATHS.test(file.path));
  const assembled = assembleTemplate({
    language,
    templateName,
    meta,
    styleFiles: new Map(
      kept
        .filter((file) => file.kind === 'TEXT')
        .map((file) => [file.path, decoder.decode(file.bytes)]),
    ),
    common: new Map(
      library
        .filter((file) => file.kind === 'TEXT')
        .map((file) => [file.path, decoder.decode(file.bytes)]),
    ),
    values,
    now,
    cvData: cv.data,
    templateId: cv.templateId,
  });
  // Images of the library the project needs (the sample photo of a CV).
  const images = assembledBinaries(meta, values, cv.data).flatMap(([path, source]) => {
    const image = library.find((file) => file.path === source && file.kind === 'BINARY');
    return image ? [{ ...image, path }] : [];
  });
  const binaries = kept.filter((file) => file.kind === 'BINARY' && !assembled.has(file.path));
  return [
    ...[...assembled].map(([path, content]) => ({
      path,
      bytes: encoder.encode(content),
      kind: 'TEXT' as const,
    })),
    ...images,
    ...binaries,
  ];
}

/**
 * A cover letter of the wizard v2 (docs/spec.md, "Lettre de motivation"): the variant's files with
 * lettre-donnees.tex written from the wizard's data (every value escaped, the template's samples
 * where it gave nothing) and lettre-exemples.tex, the samples the style compares it with. Null for
 * a variant without that data file.
 */
export function assembleLetter(
  files: readonly ExtractedFile[],
  data: LetterData,
  language: TemplateLanguage,
  templateId: string,
): ExtractedFile[] | null {
  const source = files.find((file) => file.path === LETTER_DATA_FILE && file.kind === 'TEXT');
  if (!source) return null;
  const samples = letterSamplesOf(decoder.decode(source.bytes));
  const written = writeLetterData({
    data,
    header: { kind: 'letter', language, template: templateId },
    samples,
  });
  return [
    ...files.filter((file) => file.path !== LETTER_DATA_FILE && file.path !== LETTER_SAMPLES_FILE),
    { path: LETTER_DATA_FILE, bytes: encoder.encode(written), kind: 'TEXT' },
    {
      path: LETTER_SAMPLES_FILE,
      bytes: encoder.encode(writeLetterSamples(samples, language)),
      kind: 'TEXT',
    },
  ];
}

/** The wizard kept the gallery's assembly (general profile, preview domain, design cover). */
export function keepsDefaultAssembly(
  files: readonly ExtractedFile[],
  values: TemplateFieldValues,
): boolean {
  const main = files.find((file) => file.path === 'main.tex');
  const meta = main ? readStyleMeta(decoder.decode(main.bytes)) : null;
  if (!meta) return true;
  return (
    (values.profile ?? 'burkina') === 'burkina' &&
    (values.domain ?? meta.defaultDomain) === meta.defaultDomain &&
    (values.cover ?? 'design') === 'design' &&
    values.photo !== false &&
    (!meta.cv ||
      !values.sections ||
      chosenCvSections(meta.cv, values).length === cvSectionsOf(meta.cv.sample).length)
  );
}
