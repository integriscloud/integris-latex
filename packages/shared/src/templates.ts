import { z } from 'zod';
import { COMPILE_ISSUE_IDS } from './compile-log.js';

// Gallery and start wizard of the templates (docs/spec.md, "Lot Perfectionnement V1").

/** Gallery tabs of the public templates. Official templates have their own tab. */
export const TEMPLATE_GROUPS = ['studies', 'research', 'teaching', 'personal'] as const;
export type TemplateGroup = (typeof TEMPLATE_GROUPS)[number];

/** Type of a template and the gallery tab it belongs to (null: shown under "All" only). */
export const TEMPLATE_CATEGORY_GROUPS = {
  'memoire-licence': 'studies',
  'memoire-master': 'studies',
  memoire: 'studies',
  these: 'studies',
  'rapport-stage': 'studies',
  'rapport-projet': 'studies',
  rapport: 'studies',
  'page-de-garde': 'studies',
  protocole: 'studies',
  article: 'research',
  poster: 'research',
  beamer: 'research',
  cours: 'teaching',
  td: 'teaching',
  examen: 'teaching',
  qcm: 'teaching',
  cv: 'personal',
  lettre: 'personal',
  'rapport-activite': 'personal',
  'proces-verbal': 'personal',
  facture: 'personal',
  livre: 'personal',
  autre: null,
} as const satisfies Record<string, TemplateGroup | null>;

export type TemplateCategory = keyof typeof TEMPLATE_CATEGORY_GROUPS;
export const TEMPLATE_CATEGORIES = Object.keys(TEMPLATE_CATEGORY_GROUPS) as TemplateCategory[];

export function isTemplateCategory(category: string): category is TemplateCategory {
  return Object.hasOwn(TEMPLATE_CATEGORY_GROUPS, category);
}

/** Gallery tab of a category; official templates (category "official") and unknown ones: null. */
export function templateGroupOf(category: string): TemplateGroup | null {
  return isTemplateCategory(category) ? TEMPLATE_CATEGORY_GROUPS[category] : null;
}

/**
 * Style of a template, shown as a tag and offered as a filter of the gallery: the five templates
 * of a document type cover the five styles (docs/spec.md, "Lot Perfectionnement V1").
 */
export const TEMPLATE_STYLES = [
  'moderne',
  'classique',
  'colore',
  'sobre',
  'institutionnel',
] as const;
export type TemplateStyle = (typeof TEMPLATE_STYLES)[number];

export function isTemplateStyle(style: string | null | undefined): style is TemplateStyle {
  return !!style && (TEMPLATE_STYLES as readonly string[]).includes(style);
}

/** Languages a template variant can be written in. */
export const TEMPLATE_LANGUAGES = ['fr', 'en'] as const;
export type TemplateLanguage = (typeof TEMPLATE_LANGUAGES)[number];

/**
 * Languages of a template from the paths of its archive: a bilingual template keeps each variant
 * in a top-level `fr/` or `en/` folder; any other layout is one variant at the root.
 */
export function templateVariantLanguages(paths: readonly string[]): TemplateLanguage[] | null {
  if (!paths.length) return null;
  const found = new Set<TemplateLanguage>();
  for (const path of paths) {
    const top = path.slice(0, path.indexOf('/') + 1);
    const language = TEMPLATE_LANGUAGES.find((item) => top === `${item}/`);
    if (!language) return null;
    found.add(language);
  }
  return found.size > 1 ? TEMPLATE_LANGUAGES.filter((item) => found.has(item)) : null;
}

/** Known languages of a stored template, French when none is left. */
export function templateLanguagesOf(languages: readonly string[]): TemplateLanguage[] {
  const known = TEMPLATE_LANGUAGES.filter((language) => languages.includes(language));
  return known.length ? known : ['fr'];
}

/** Folder of a variant in the archive: `fr/`, `en/`, or the root of a one-language template. */
export function templateVariantPrefix(
  languages: readonly string[],
  language: TemplateLanguage,
): string {
  return languages.length > 1 ? `${language}/` : '';
}

/** Fields the wizard may fill, in the order of the form. */
export const TEMPLATE_FIELDS = [
  'title',
  'subtitle',
  'author',
  'jobTitle',
  'summary',
  'ministry',
  'institution',
  'school',
  'department',
  'program',
  'option',
  'laboratory',
  'doctoralSchool',
  'company',
  // Cover letter (family 4): who it is addressed to; the motivations and the closing formula are
  // paragraphs (TEMPLATE_LONG_FIELDS).
  'recipient',
  'motivation',
  'closing',
  'internshipPeriod',
  'mentor',
  'mentorRole',
  'supervisor',
  'supervisorRole',
  'cosupervisor',
  'president',
  'examiner',
  'orderNumber',
  'year',
  'date',
  'email',
  'phone',
  'city',
  'website',
  'country',
  'motto',
  'palette',
  'profile',
  'domain',
  'cover',
  'photo',
  'sections',
  'publications',
  'ats',
] as const;
export type TemplateField = (typeof TEMPLATE_FIELDS)[number];

/**
 * Sections of a CV (family 2), offered as checkboxes by the wizard and pre-filled with editable
 * samples. Publications only in the academic CVs (`publications` marker).
 */
export const CV_SECTIONS = [
  'experience',
  'education',
  'skills',
  'languages',
  'interests',
  'references',
  'publications',
] as const;
export type CvSection = (typeof CV_SECTIONS)[number];

/**
 * Institution profiles of the wizard (docs/spec.md, "Lot Perfectionnement V1", point 7): the
 * structure and presentation rules of an institution, applied on top of a template's style.
 * Their full definitions are in template-assembly.ts.
 */
export const TEMPLATE_PROFILE_IDS = [
  'burkina',
  'esi-master',
  'esi-licence',
  'iam-licence',
  'isfp-master',
] as const;
export type TemplateProfileId = (typeof TEMPLATE_PROFILE_IDS)[number];

/** Domains of the sample contents, or none (a commented empty plan). */
export const TEMPLATE_DOMAINS = [
  'informatique',
  'sante',
  'gestion',
  'droit-lettres',
  'ingenieur',
  'aucun',
] as const;
export type TemplateDomain = (typeof TEMPLATE_DOMAINS)[number];

/** Cover of an assembled template: the template's design, or the one the profile describes. */
export const TEMPLATE_COVERS = ['design', 'conforme'] as const;
export type TemplateCover = (typeof TEMPLATE_COVERS)[number];

/** Fields the wizard asks as choices rather than text. */
export const TEMPLATE_CHOICE_FIELDS = [
  'palette',
  'profile',
  'domain',
  'cover',
  'photo',
  'sections',
] as const;

/**
 * Markers that only describe the template to the wizard, never sent back: `publications` (an
 * academic CV, whose Publications section is offered) and `ats` (a CV laid out for applicant
 * tracking systems, whose photo option carries an advice).
 */
export const TEMPLATE_MARKER_FIELDS = ['publications', 'ats'] as const;

/**
 * Colour palettes a template may offer (`% @field palette` on the line naming it): one set of
 * sources, the colours chosen in the wizard. Green and gold by default.
 */
export const TEMPLATE_PALETTES = ['vertor', 'nuit', 'bordeaux', 'noiretblanc'] as const;
export type TemplatePalette = (typeof TEMPLATE_PALETTES)[number];

/**
 * Countries the wizard offers for the official header of a document (`country` field): the name
 * as printed at the top of official documents, and the national motto, verified against each
 * country's constitution or founding charter (docs/catalogue-modeles.md). Choosing a country fills
 * the `motto` field, which stays editable; mottos stay in French, as on official documents.
 */
export const TEMPLATE_COUNTRIES = [
  {
    code: 'BF',
    fr: 'BURKINA FASO',
    en: 'BURKINA FASO',
    motto: 'La Patrie ou la Mort, nous Vaincrons',
  },
  {
    code: 'CI',
    fr: "RÉPUBLIQUE DE CÔTE D'IVOIRE",
    en: "REPUBLIC OF CÔTE D'IVOIRE",
    motto: 'Union – Discipline – Travail',
  },
  {
    code: 'ML',
    fr: 'RÉPUBLIQUE DU MALI',
    en: 'REPUBLIC OF MALI',
    motto: 'Un Peuple – Un But – Une Foi',
  },
  {
    code: 'NE',
    fr: 'RÉPUBLIQUE DU NIGER',
    en: 'REPUBLIC OF NIGER',
    motto: 'Fraternité – Travail – Progrès',
  },
  {
    code: 'TG',
    fr: 'RÉPUBLIQUE TOGOLAISE',
    en: 'TOGOLESE REPUBLIC',
    motto: 'Travail – Liberté – Patrie',
  },
  {
    code: 'BJ',
    fr: 'RÉPUBLIQUE DU BÉNIN',
    en: 'REPUBLIC OF BENIN',
    motto: 'Fraternité – Justice – Travail',
  },
  {
    code: 'SN',
    fr: 'RÉPUBLIQUE DU SÉNÉGAL',
    en: 'REPUBLIC OF SENEGAL',
    motto: 'Un Peuple – Un But – Une Foi',
  },
] as const;
export type TemplateCountry = (typeof TEMPLATE_COUNTRIES)[number];

type NonTextField =
  (typeof TEMPLATE_CHOICE_FIELDS)[number] | (typeof TEMPLATE_MARKER_FIELDS)[number];

/** Fields typed as text in the wizard (the palette is a choice among TEMPLATE_PALETTES). */
export const TEMPLATE_TEXT_FIELDS = TEMPLATE_FIELDS.filter(
  (field): field is Exclude<TemplateField, NonTextField> =>
    !(TEMPLATE_CHOICE_FIELDS as readonly string[]).includes(field) &&
    !(TEMPLATE_MARKER_FIELDS as readonly string[]).includes(field),
);

/** Longest value of a field, after cleaning. */
export const TEMPLATE_FIELD_MAX = 200;
/** Longest summary of a CV (a few sentences, typed on three lines in the wizard). */
export const TEMPLATE_SUMMARY_MAX = 600;

/**
 * Fields typed as a paragraph (a text area in the wizard), with their longest value: the
 * summary of a CV or the opening of a letter, the motivations and the closing formula of a
 * letter. A paragraph stays one paragraph (line breaks become spaces).
 */
export const TEMPLATE_LONG_FIELDS = {
  summary: TEMPLATE_SUMMARY_MAX,
  motivation: 1000,
  closing: 300,
} as const satisfies Partial<Record<TemplateField, number>>;

export function isLongTemplateField(field: string): field is keyof typeof TEMPLATE_LONG_FIELDS {
  return Object.hasOwn(TEMPLATE_LONG_FIELDS, field);
}

/** Longest value of a given field. */
export function templateFieldMax(field: TemplateField): number {
  return isLongTemplateField(field) ? TEMPLATE_LONG_FIELDS[field] : TEMPLATE_FIELD_MAX;
}

/**
 * A field marker: the value is the last brace group of a line ending with `% @field <key>`, e.g.
 * `\newcommand{\IntegrisTitre}{Titre du mémoire} % @field title`. The value holds no brace.
 */
const FIELD_LINE = /^(.*\{)([^{}]*)(\}[ \t]*%[ \t]*@field[ \t]+([a-zA-Z]+)[ \t]*\r?)$/;

/** Wizard fields declared in a source file, known keys only, in the form's order. */
export function parseTemplateFields(text: string): TemplateField[] {
  const found = new Set<string>();
  for (const line of text.split('\n')) {
    const key = FIELD_LINE.exec(line)?.[4];
    if (key) found.add(key);
  }
  return TEMPLATE_FIELDS.filter((field) => found.has(field));
}

const LATEX_SPECIALS: Record<string, string> = {
  '\\': '\\textbackslash{}',
  '{': '\\{',
  '}': '\\}',
  $: '\\$',
  '&': '\\&',
  '#': '\\#',
  '^': '\\textasciicircum{}',
  _: '\\_',
  '%': '\\%',
  '~': '\\textasciitilde{}',
};

/** One line of text, without control characters, at most `max` characters. */
export function cleanFieldValue(value: string, max = TEMPLATE_FIELD_MAX): string {
  return Array.from(
    value
      .replace(/[\p{Cc}\u2028\u2029]+/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim(),
  )
    .slice(0, max)
    .join('');
}

/** Text as LaTeX prints it: every special character escaped, so no command can be injected. */
export function escapeLatex(value: string): string {
  return value.replace(/[\\{}$&#^_%~]/g, (char) => LATEX_SPECIALS[char]!);
}

/**
 * Puts the wizard's values in a source file: each marked line gets its value escaped; a field
 * left empty (or not sent) keeps the template's sample value.
 */
export function fillTemplateFields(
  text: string,
  values: Partial<Record<TemplateField, unknown>>,
): string {
  return text
    .split('\n')
    .map((line) => {
      const match = FIELD_LINE.exec(line);
      const key = match?.[4] as TemplateField | undefined;
      const given = key && Object.hasOwn(values, key) ? values[key] : undefined;
      const value = typeof given === 'string' ? cleanFieldValue(given, templateFieldMax(key!)) : '';
      return match && value ? `${match[1]}${escapeLatex(value)}${match[3]}` : line;
    })
    .join('\n');
}

export const templateFieldValuesSchema = z
  .object({
    ...(Object.fromEntries(
      TEMPLATE_TEXT_FIELDS.map((field) => [field, z.string().max(2000).optional()]),
    ) as Record<Exclude<TemplateField, NonTextField>, z.ZodOptional<z.ZodString>>),
    palette: z.enum(TEMPLATE_PALETTES).optional(),
    profile: z.enum(TEMPLATE_PROFILE_IDS).optional(),
    domain: z.enum(TEMPLATE_DOMAINS).optional(),
    cover: z.enum(TEMPLATE_COVERS).optional(),
    /** A CV with its photo (true by default): photo.jpg, the sample or the user's own. */
    photo: z.boolean().optional(),
    /** Sections of a CV, in any order (the template orders them); all by default. */
    sections: z.array(z.enum(CV_SECTIONS)).max(CV_SECTIONS.length).optional(),
  })
  .strict();
export type TemplateFieldValues = z.infer<typeof templateFieldValuesSchema>;

/** Pages of a template drawn for the gallery: its cover and an inside page. */
export const TEMPLATE_PREVIEW_PAGES = 2;

/**
 * Pages a template shows in the gallery, named in its main file by a line such as
 * `% @preview-pages 1 7` (cover, then a chapter page rather than the acknowledgements). Pages 1
 * and 2 when the line is missing or invalid.
 */
export function templatePreviewPages(text: string): number[] {
  const match = /^%[ \t]*@preview-pages[ \t]+([1-9]\d?)(?:[ \t]+([1-9]\d?))?[ \t]*\r?$/m.exec(text);
  if (!match) return [1, 2];
  return [Number(match[1]), ...(match[2] ? [Number(match[2])] : [])];
}

/** Object key, in compile-output, of the image of one page of one variant of a template. */
export function templatePreviewKey(
  templateId: string,
  language: TemplateLanguage,
  sourceHash: string,
  page = 1,
): string {
  const suffix = page > 1 ? `-${page}` : '';
  return `${TEMPLATE_PREVIEW_PREFIX}${templateId}/${language}-${sourceHash.slice(0, 16)}${suffix}.jpg`;
}
export const TEMPLATE_PREVIEW_PREFIX = 'template-previews/';

const previewKeySchema = z.string().startsWith(TEMPLATE_PREVIEW_PREFIX).endsWith('.jpg').max(255);
const previewCacheKeySchema = z
  .string()
  .startsWith(TEMPLATE_PREVIEW_PREFIX)
  .endsWith('.cache.tar')
  .max(255);

/**
 * Object key, in compile-output, of the compile cache of a template variant (aux, toc, bbl…): a
 * project created from the template starts with it, so its first compilation needs one pass
 * instead of three (docs/spec.md, "Lot Perfectionnement V1").
 */
export function templateCacheKey(
  templateId: string,
  language: TemplateLanguage,
  sourceHash: string,
): string {
  return `${TEMPLATE_PREVIEW_PREFIX}${templateId}/${language}-${sourceHash.slice(0, 16)}.cache.tar`;
}

/**
 * Images of one variant: its first pages (cover, then an inside page when there is one) and the
 * size in pixels of the first, which gives the card its format (landscape for slides).
 */
export const templatePreviewImagesSchema = z.object({
  pages: z.array(previewKeySchema).min(1).max(TEMPLATE_PREVIEW_PAGES),
  width: z.number().int().positive().max(4000),
  height: z.number().int().positive().max(4000),
  /** Compile cache of the variant, for the projects created from it (absent: none kept). */
  cache: previewCacheKeySchema.optional(),
});
export type TemplatePreviewImages = z.infer<typeof templatePreviewImagesSchema>;

/** BullMQ job name of a preview, in the compile queue (the worker's Redis user reaches no other). */
export const TEMPLATE_PREVIEW_JOB = 'template-preview';

/** Queue priority of a preview: after every compilation of a user. */
export const TEMPLATE_PREVIEW_PRIORITY = 10;

/** Duration of a preview run (compilation, then two Ghostscript runs of 30 s in all). */
export const TEMPLATE_PREVIEW_SECONDS = 120;

/** Validity of the presigned GET URL of the template archive (low priority: it may wait). */
export const TEMPLATE_ARCHIVE_URL_SECONDS = 3600;

export const templatePreviewJobSchema = z.object({
  templateId: z.string().min(1).max(64),
  sourceHash: z.string().regex(/^[0-9a-f]{64}$/),
  /** Presigned GET URL of the template ZIP, and its exact size. */
  archiveUrl: z.url(),
  archiveBytes: z.number().int().positive(),
  variants: z
    .array(
      z.object({
        language: z.enum(TEMPLATE_LANGUAGES),
        /** Folder of the variant in the archive, or "-" for its root. */
        folder: z.enum(['-', ...TEMPLATE_LANGUAGES]),
        /** Main file, relative to the variant folder. */
        mainFile: z.string().min(1).max(255),
        /** Pages drawn: the cover and an inside page (`% @preview-pages` of the main file). */
        pages: z
          .array(z.number().int().min(1).max(99))
          .min(1)
          .max(TEMPLATE_PREVIEW_PAGES)
          .default([1, 2]),
        /** Where the images of those pages go in compile-output, in the same order. */
        outputKeys: z.array(previewKeySchema).min(1).max(TEMPLATE_PREVIEW_PAGES),
        /** Where the compile cache of the variant goes in compile-output. */
        cacheKey: previewCacheKeySchema.optional(),
        /** Shorter limit of an on-demand preview of the wizard v2 (TEMPLATE_PREVIEW_SECONDS at most). */
        seconds: z.number().int().min(5).max(TEMPLATE_PREVIEW_SECONDS).optional(),
      }),
    )
    .min(1)
    .max(TEMPLATE_LANGUAGES.length),
});
export type TemplatePreviewJob = z.infer<typeof templatePreviewJobSchema>;

/** Why a variant has no preview. */
export const TEMPLATE_PREVIEW_FAILURES = [
  /** The archive holds no file, or none for a language. */
  'empty_archive',
  /** The archive cannot be read (see `archiveError`). */
  'invalid_archive',
  /** The variant holds no `.tex` file to compile. */
  'no_main_file',
  /** TeX stopped on errors (the first ones are kept, translated by the app). */
  'compile_error',
  /** No PDF and no error TeX could name. */
  'no_pdf',
  'timeout',
  'memory',
  'output_too_large',
  'sources_unavailable',
  'internal',
] as const;
export type TemplatePreviewFailure = (typeof TEMPLATE_PREVIEW_FAILURES)[number];

/** TeX errors kept with a failed preview (docs/spec.md, "Compilation": the first 1 to 3). */
export const TEMPLATE_PREVIEW_ISSUES = 3;

/** One TeX error of a failed preview, translated by the app like those of the editor. */
export const templatePreviewIssueSchema = z.object({
  id: z.enum(COMPILE_ISSUE_IDS),
  /** File of the variant, or null when the message is not tied to one. */
  file: z.string().max(300).nullable(),
  line: z.number().int().positive().nullable(),
  args: z.record(z.string(), z.string().max(200)),
});
export type TemplatePreviewIssue = z.infer<typeof templatePreviewIssueSchema>;

export const templatePreviewResultSchema = z.object({
  /** Images per language that produced them. */
  previews: z.partialRecord(z.enum(TEMPLATE_LANGUAGES), templatePreviewImagesSchema),
  failures: z.partialRecord(z.enum(TEMPLATE_LANGUAGES), z.enum(TEMPLATE_PREVIEW_FAILURES)),
  /** First TeX errors of a failed variant. Absent from the results of older workers. */
  issues: z
    .partialRecord(
      z.enum(TEMPLATE_LANGUAGES),
      z.array(templatePreviewIssueSchema).max(TEMPLATE_PREVIEW_ISSUES),
    )
    .optional(),
});
export type TemplatePreviewResult = z.infer<typeof templatePreviewResultSchema>;

/** Reasons a ZIP is refused, shown when a stored archive can no longer be read. */
export const TEMPLATE_ARCHIVE_ERRORS = [
  'archive_invalid',
  'archive_encrypted',
  'archive_unsafe',
  'archive_too_many_files',
  'archive_too_big_uncompressed',
] as const;
export type TemplateArchiveError = (typeof TEMPLATE_ARCHIVE_ERRORS)[number];

/** Files of the archive named when a variant has no `.tex` file. */
export const TEMPLATE_PREVIEW_FILES_SHOWN = 5;

/**
 * Details of a failed preview, shown to the template's managers (back-office, official
 * templates) so they can fix the archive.
 */
export const templatePreviewDetailSchema = z.object({
  /** Language of the variant that failed, or null when the whole archive is at fault. */
  language: z.enum(TEMPLATE_LANGUAGES).nullable(),
  /** File compiled, relative to the variant's folder. */
  mainFile: z.string().max(255).nullable(),
  /** First files of the variant when it holds no `.tex` file, and their number. */
  files: z.array(z.string().max(300)).max(TEMPLATE_PREVIEW_FILES_SHOWN),
  fileCount: z.number().int().nonnegative(),
  archiveError: z.enum(TEMPLATE_ARCHIVE_ERRORS).nullable(),
  issues: z.array(templatePreviewIssueSchema).max(TEMPLATE_PREVIEW_ISSUES),
});
export type TemplatePreviewDetail = z.infer<typeof templatePreviewDetailSchema>;

/** Failure of the previews of a template, as shown to its managers. */
export const templatePreviewProblemSchema = z.object({
  error: z.enum(TEMPLATE_PREVIEW_FAILURES),
  detail: templatePreviewDetailSchema.nullable(),
});
export type TemplatePreviewProblem = z.infer<typeof templatePreviewProblemSchema>;

/** The failure stored on a template, or null; an unknown stored code reads as "internal". */
export function templatePreviewProblem(template: {
  previewError: string | null;
  previewDetail: unknown;
}): TemplatePreviewProblem | null {
  const error = z.enum(TEMPLATE_PREVIEW_FAILURES).safeParse(template.previewError);
  if (!error.success) return template.previewError ? { error: 'internal', detail: null } : null;
  const detail = templatePreviewDetailSchema.safeParse(template.previewDetail);
  return { error: error.data, detail: detail.success ? detail.data : null };
}

/** State of the previews of a template, shown in the back-office and the official templates. */
export const TEMPLATE_PREVIEW_STATES = ['pending', 'ready', 'failed'] as const;
export type TemplatePreviewState = (typeof TEMPLATE_PREVIEW_STATES)[number];

export function templatePreviewState(template: {
  sourceHash: string | null;
  previewHash: string | null;
  previewError: string | null;
}): TemplatePreviewState {
  if (!template.sourceHash || template.previewHash !== template.sourceHash) return 'pending';
  return template.previewError ? 'failed' : 'ready';
}

/** Template of the gallery and the wizard. */
export const templateSummarySchema = z.object({
  id: z.string().min(1).max(64),
  name: z.string(),
  description: z.string().nullable(),
  category: z.string(),
  /** Gallery tab; null for official templates and "other". */
  group: z.enum(TEMPLATE_GROUPS).nullable(),
  /** Style tag (moderne, classique…), when the template has one. */
  style: z.enum(TEMPLATE_STYLES).nullable(),
  scope: z.enum(['PUBLIC', 'ORGANIZATION']),
  /** Organization of an official template. */
  organizationName: z.string().nullable(),
  institution: z.string().nullable(),
  languages: z.array(z.enum(TEMPLATE_LANGUAGES)).min(1),
  fields: z.array(z.enum(TEMPLATE_FIELDS)),
  /** Signed links (files domain) of the first pages per language, when ready, and their size. */
  previews: z.partialRecord(
    z.enum(TEMPLATE_LANGUAGES),
    z.object({
      pages: z.array(z.string()).min(1).max(TEMPLATE_PREVIEW_PAGES),
      width: z.number().int().positive(),
      height: z.number().int().positive(),
    }),
  ),
  /**
   * CVs of the wizard v2, one template only: signed links of the first page in each preset
   * palette, per language, when made (palette → link).
   */
  palettePreviews: z
    .partialRecord(z.enum(TEMPLATE_LANGUAGES), z.record(z.string(), z.string()))
    .optional(),
});
export type TemplateSummary = z.infer<typeof templateSummarySchema>;

/** A tab of the gallery: every template, a group, or the official templates of the institution. */
export type GalleryTab = 'all' | TemplateGroup | 'official';

/**
 * Tabs of the gallery that hold at least one template, in their order: no empty category is
 * shown, a family appears with its first template (docs/spec.md, "Galerie de modèles").
 */
export function galleryTabs(
  templates: readonly Pick<TemplateSummary, 'group' | 'scope'>[],
): GalleryTab[] {
  return [
    'all',
    ...TEMPLATE_GROUPS.filter((group) => templates.some((template) => template.group === group)),
    ...(templates.some((template) => template.scope === 'ORGANIZATION')
      ? (['official'] as const)
      : []),
  ];
}

/** Document types of the public templates shown, in the order of TEMPLATE_CATEGORIES. */
export function galleryTypes(
  templates: readonly Pick<TemplateSummary, 'category' | 'scope'>[],
): TemplateCategory[] {
  return TEMPLATE_CATEGORIES.filter((category) =>
    templates.some((template) => template.scope === 'PUBLIC' && template.category === category),
  );
}

export const templateListSchema = z.array(templateSummarySchema);
