import { z } from 'zod';
import { CV_DATA_SECTIONS, CV_TEXT_FIELDS, cvDataSchema } from './cv-data.js';
import { LETTER_LISTS, LETTER_TEXT_FIELDS, letterDataSchema } from './letter-data.js';
import { CV_PALETTE_IDS } from './palettes.js';
import {
  CV_SECTIONS,
  TEMPLATE_LANGUAGES,
  TEMPLATE_PREVIEW_PREFIX,
  type TemplateLanguage,
} from './templates.js';

// Wizard v2 (docs/spec.md, "Lot Perfectionnement V1", point 3 bis): live preview, precomputed
// previews of the preset palettes, server-side drafts.

/** Job name of an on-demand preview in WIZARD_PREVIEW_QUEUE. */
export const WIZARD_PREVIEW_JOB = 'wizard-preview';
/** Job id prefix of the precomputed preview of a palette (compile queue, like the gallery's). */
export const PALETTE_PREVIEW_JOB_PREFIX = 'tpl-pal-';

/** First page of a template variant in a preset palette, made from `sourceHash`. */
export function templatePalettePreviewKey(
  templateId: string,
  language: TemplateLanguage,
  palette: string,
  sourceHash: string,
): string {
  return `${TEMPLATE_PREVIEW_PREFIX}${templateId}/${language}-${palette}-${sourceHash.slice(0, 16)}.jpg`;
}

/**
 * Sources (ZIP, projects bucket: the API key may not write compile-output, the worker reads it by
 * a presigned URL) and first page (compile-output) of an on-demand preview, keyed by the
 * fingerprint of its sources.
 */
export const WIZARD_PREVIEW_ARCHIVES = 'wizard-previews/';
export const wizardPreviewArchiveKey = (hash: string) => `${WIZARD_PREVIEW_ARCHIVES}${hash}.zip`;
export const wizardPreviewKey = (hash: string) => `${TEMPLATE_PREVIEW_PREFIX}wizard/${hash}.jpg`;

const imageSchema = z.object({
  key: z.string().startsWith(TEMPLATE_PREVIEW_PREFIX).max(255),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
});

/** `Template.palettePreviews`: first pages per language and preset palette, for `hash`. */
export const palettePreviewsSchema = z.object({
  hash: z.string().regex(/^[0-9a-f]{64}$/),
  images: z.partialRecord(
    z.enum(TEMPLATE_LANGUAGES),
    z.partialRecord(z.enum(CV_PALETTE_IDS), imageSchema),
  ),
  /** Palettes that did not compile: not retried before the sources change. */
  failed: z.array(z.enum(CV_PALETTE_IDS)).default([]),
});
export type PalettePreviews = z.infer<typeof palettePreviewsSchema>;

/** Signed links of the precomputed previews of a template, per language and palette. */
export const palettePreviewLinksSchema = z.partialRecord(
  z.enum(TEMPLATE_LANGUAGES),
  z.partialRecord(z.enum(CV_PALETTE_IDS), z.string()),
);
export type PalettePreviewLinks = z.infer<typeof palettePreviewLinksSchema>;

/**
 * Data of the wizard v2: a cover letter (its `kind`) or a CV. The letter comes first: a CV's
 * schema is strict and refuses `kind`, a letter's requires it.
 */
export const wizardDataSchema = z.union([letterDataSchema, cvDataSchema]);
export type WizardData = z.infer<typeof wizardDataSchema>;

/** What the wizard sends for a preview with the user's data (POST templates/:id/apercu). */
export const wizardPreviewRequestSchema = z
  .object({
    language: z.enum(TEMPLATE_LANGUAGES),
    data: wizardDataSchema,
  })
  .strict();
export type WizardPreviewRequest = z.input<typeof wizardPreviewRequestSchema>;

/** State of an on-demand preview: being made, ready (signed link), or failed. */
export const wizardPreviewStateSchema = z.discriminatedUnion('state', [
  z.object({ state: z.literal('pending'), hash: z.string() }),
  z.object({
    state: z.literal('ready'),
    hash: z.string(),
    url: z.string(),
    width: z.number().int().positive(),
    height: z.number().int().positive(),
  }),
  z.object({ state: z.literal('failed'), hash: z.string() }),
]);
export type WizardPreviewState = z.infer<typeof wizardPreviewStateSchema>;

/** Time limit of an on-demand preview (a CV compiles cold in about 11 s). */
export const WIZARD_PREVIEW_SECONDS = 30;
/** Largest photo kept with a draft: the browser crops it to 600 × 800. */
export const DRAFT_PHOTO_MAX_BYTES = 2 * 1024 * 1024;
/** Size of the photo of a draft, as the browser crops it (portrait 3:4); any other is refused. */
export const DRAFT_PHOTO_WIDTH = 600;
export const DRAFT_PHOTO_HEIGHT = 800;

/** Days a draft is kept without a change. */
export const TEMPLATE_DRAFT_DAYS = 30;
/** Days an on-demand preview stays in the cache. */
export const WIZARD_PREVIEW_CACHE_DAYS = 7;

/** A draft as the wizard saves it (PUT templates/:id/brouillon). */
export const templateDraftInputSchema = z
  .object({
    language: z.enum(TEMPLATE_LANGUAGES),
    step: z.number().int().min(0).max(50),
    data: wizardDataSchema,
  })
  .strict();
export type TemplateDraftInput = z.input<typeof templateDraftInputSchema>;

export const templateDraftSchema = z.object({
  templateId: z.string(),
  language: z.enum(TEMPLATE_LANGUAGES),
  step: z.number().int(),
  data: wizardDataSchema,
  /** A photo was uploaded in the wizard (it shows in the preview). */
  hasPhoto: z.boolean(),
  updatedAt: z.string(),
});
export type TemplateDraft = z.infer<typeof templateDraftSchema>;

/** GET template-drafts/:templateId. */
export const templateDraftResponseSchema = z.object({ draft: templateDraftSchema.nullable() });

/** Drafts of a user, for "Reprendre mon CV" in the gallery. */
export const templateDraftListSchema = z.array(
  z.object({ templateId: z.string(), updatedAt: z.string() }),
);

/** The form of a CV project (GET projects/:id/form). */
export const cvFormSchema = z.object({
  /** intact: as the form wrote it; modified: edited by hand; unreadable: not fully understood. */
  status: z.enum(['intact', 'modified', 'unreadable']),
  language: z.enum(TEMPLATE_LANGUAGES),
  templateId: z.string().nullable(),
  data: cvDataSchema,
  /** Fields and shown sections still holding the template's sample ("À compléter"). */
  pending: z.array(z.enum([...CV_TEXT_FIELDS, ...CV_DATA_SECTIONS])),
  /** Fingerprint of cv-donnees.tex as read, sent back with a save. */
  fingerprint: z.string(),
  /** Sections the CV offers, in its order. */
  sections: z.array(z.enum(CV_SECTIONS)),
  /** Laid out for applicant tracking systems (the photo advice). */
  ats: z.boolean(),
});
export type CvForm = z.infer<typeof cvFormSchema>;

/** The form of a cover letter project (GET projects/:id/form): lettre-donnees.tex read back. */
export const letterFormSchema = z.object({
  kind: z.literal('letter'),
  status: z.enum(['intact', 'modified', 'unreadable']),
  language: z.enum(TEMPLATE_LANGUAGES),
  templateId: z.string().nullable(),
  data: letterDataSchema,
  pending: z.array(z.enum([...LETTER_TEXT_FIELDS, ...LETTER_LISTS])),
  fingerprint: z.string(),
});
export type LetterForm = z.infer<typeof letterFormSchema>;

/** The form of a project made with the wizard v2: a letter (its `kind`) or a CV. */
export const wizardFormSchema = z.union([letterFormSchema, cvFormSchema]);
export type WizardForm = z.infer<typeof wizardFormSchema>;

/** A save of the form (PUT projects/:id/form): `confirm` replaces a file edited by hand. */
export const cvFormSaveSchema = z
  .object({
    data: wizardDataSchema,
    fingerprint: z.string().max(64),
    confirm: z.boolean().default(false),
  })
  .strict();
export type CvFormSave = z.input<typeof cvFormSaveSchema>;
