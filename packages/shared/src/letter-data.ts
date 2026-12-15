import { z } from 'zod';
import {
  FINGERPRINT_LINE,
  fingerprinted,
  HEADER_LINE,
  normalizeLatex,
  plainText,
  readCalls,
  readGroup,
  textFingerprint,
  withoutComments,
} from './cv-data.js';
import { cvPaletteSchema, DEFAULT_CV_PALETTE, paletteColors, textOn } from './palettes.js';
import {
  cleanFieldValue,
  escapeLatex,
  TEMPLATE_FIELD_MAX,
  TEMPLATE_SUMMARY_MAX,
  type TemplateLanguage,
} from './templates.js';

// Data of a cover letter made with the wizard v2 (docs/spec.md, "Lot Perfectionnement V1",
// point 3 bis, and "Lettre de motivation"): like a CV, the wizard only writes lettre-donnees.tex
// (macros and lists, every value escaped), main.tex and the style keep the layout. The file is
// read back when the wizard is reopened from the project; its last line holds a fingerprint that
// tells whether it was edited by hand since.

/** Data file of a letter project, and the samples it is compared with ("À compléter"). */
export const LETTER_DATA_FILE = 'lettre-donnees.tex';
export const LETTER_SAMPLES_FILE = 'lettre-exemples.tex';

/** Text fields of a letter, in the order of the wizard's steps. */
export const LETTER_TEXT_FIELDS = [
  'author',
  'city',
  'phone',
  'email',
  'recipient',
  'company',
  'department',
  'companyAddress',
  'jobTitle',
  'date',
  'availability',
  'salutation',
  'summary',
  'closing',
  'signature',
] as const;
export type LetterTextField = (typeof LETTER_TEXT_FIELDS)[number];

/** Macro of each text field in lettre-donnees.tex. */
export const LETTER_FIELD_MACROS: Record<LetterTextField, string> = {
  author: 'Nom',
  city: 'Ville',
  phone: 'Telephone',
  email: 'Courriel',
  recipient: 'Destinataire',
  company: 'Entreprise',
  department: 'Service',
  companyAddress: 'AdresseEntreprise',
  jobTitle: 'PosteVise',
  date: 'LieuDate',
  availability: 'Disponibilite',
  salutation: 'Salutation',
  summary: 'Accroche',
  closing: 'Politesse',
  signature: 'Signature',
};

/** Paragraphs and lists of a letter: the body, the strengths and the enclosures (sidebar). */
export const LETTER_LISTS = ['strengths', 'motivation', 'enclosures'] as const;
export type LetterList = (typeof LETTER_LISTS)[number];

/** Macro of an item of each list. */
export const LETTER_LIST_MACROS: Record<LetterList, string> = {
  motivation: 'Paragraphe',
  strengths: 'PointFort',
  enclosures: 'PieceJointe',
};

/** Items per list: two or three paragraphs of motivations, what the sidebar holds. */
export const LETTER_LIST_MAX = {
  motivation: 3,
  strengths: 3,
  enclosures: 4,
} as const satisfies Record<LetterList, number>;

/** Longest value of each field and list item, after cleaning (Array.from: code points). */
export const LETTER_PARAGRAPH_MAX = 1000;
export const LETTER_CLOSING_MAX = 300;
/** A strength is a short label (one line of the sidebar). */
export const LETTER_STRENGTH_MAX = 40;

export function letterFieldMax(field: LetterTextField): number {
  if (field === 'summary') return TEMPLATE_SUMMARY_MAX;
  if (field === 'closing') return LETTER_CLOSING_MAX;
  return TEMPLATE_FIELD_MAX;
}

export function letterItemMax(list: LetterList): number {
  if (list === 'motivation') return LETTER_PARAGRAPH_MAX;
  if (list === 'strengths') return LETTER_STRENGTH_MAX;
  return TEMPLATE_FIELD_MAX;
}

// Raw lengths allow some room for what cleaning removes (spaces, control characters).
const text = (max: number) =>
  z
    .string()
    .max(max * 2)
    .default('');

/** What the wizard collects; an empty text or list keeps the template's sample. */
export const letterDataSchema = z
  .object({
    /** Tells a letter from a CV wherever both may come (drafts, previews, forms). */
    kind: z.literal('letter'),
    palette: cvPaletteSchema.default(DEFAULT_CV_PALETTE),
    ...(Object.fromEntries(
      LETTER_TEXT_FIELDS.map((field) => [field, text(letterFieldMax(field))]),
    ) as Record<LetterTextField, ReturnType<typeof text>>),
    motivation: z
      .array(z.string().max(LETTER_PARAGRAPH_MAX * 2))
      .max(LETTER_LIST_MAX.motivation)
      .default([]),
    strengths: z
      .array(z.string().max(LETTER_STRENGTH_MAX * 2))
      .max(LETTER_LIST_MAX.strengths)
      .default([]),
    enclosures: z
      .array(z.string().max(TEMPLATE_FIELD_MAX * 2))
      .max(LETTER_LIST_MAX.enclosures)
      .default([]),
  })
  .strict();
export type LetterData = z.infer<typeof letterDataSchema>;
export type LetterDataInput = z.input<typeof letterDataSchema>;

export const emptyLetter = (): LetterData => letterDataSchema.parse({ kind: 'letter' });

/** A letter's data, not a CV's (both travel in the same drafts, previews and forms). */
export function isLetterData(data: object): data is LetterData {
  return (data as { kind?: unknown }).kind === 'letter';
}

/** Header line of lettre-donnees.tex: what the wizard needs to reopen it. */
export const letterDataHeaderSchema = z.object({
  kind: z.literal('letter'),
  language: z.enum(['fr', 'en']),
  template: z.string().max(64).optional(),
});
export type LetterDataHeader = z.infer<typeof letterDataHeaderSchema>;

/** Samples of a letter, as LaTeX: the template's value of each field and list. */
export type LetterSamples = ReadonlyMap<LetterTextField | LetterList, string>;
/** What is still the template's sample ("À compléter"). */
export type LetterPending = LetterTextField | LetterList;

type Text = Record<TemplateLanguage, string>;
const t = (fr: string, en: string): Text => ({ fr, en });

/** Labels of the fields and lists, for the list of what is left to complete. */
export const LETTER_PENDING_LABELS: Record<LetterPending, Text> = {
  author: t('Nom', 'Name'),
  city: t('Adresse', 'Address'),
  phone: t('Téléphone', 'Phone'),
  email: t('E-mail', 'E-mail'),
  recipient: t('Destinataire', 'Addressee'),
  company: t('Entreprise ou organisme', 'Company or organisation'),
  department: t('Service', 'Department'),
  companyAddress: t("Adresse de l'entreprise", "Company's address"),
  jobTitle: t('Poste visé', 'Position'),
  date: t('Lieu et date', 'Place and date'),
  availability: t('Disponibilité', 'Availability'),
  salutation: t("Formule d'appel", 'Salutation'),
  summary: t('Accroche', 'Opening'),
  closing: t('Formule de politesse', 'Closing'),
  signature: t('Signature', 'Signature'),
  motivation: t('Motivations', 'Motivations'),
  strengths: t('Points forts', 'Strengths'),
  enclosures: t('Pièces jointes', 'Enclosures'),
};

/**
 * Fields that are never a sample to complete: the department may stay empty, and the signature
 * is the name unless the user writes another.
 */
const NEVER_PENDING: readonly LetterPending[] = ['department', 'signature'];

/** The user's value of a field, escaped, or null when empty (the sample stays). */
function fieldValue(data: LetterData, field: LetterTextField): string | null {
  const value = cleanFieldValue(data[field], letterFieldMax(field));
  return value ? escapeLatex(value) : null;
}

/** LaTeX of a list from the wizard's items, or null when it has none (the sample stays). */
function listLatex(data: LetterData, list: LetterList): string | null {
  const max = letterItemMax(list);
  const items = data[list].map((item) => cleanFieldValue(item, max)).filter(Boolean);
  if (!items.length) return null;
  return items.map((item) => `\\${LETTER_LIST_MACROS[list]}{${escapeLatex(item)}}`).join('\n');
}

export interface LetterDataFileInput {
  data: LetterData;
  header: LetterDataHeader;
  samples: LetterSamples;
}

const COMMENTS: Record<'intro' | 'palette' | LetterList, Text> = {
  intro: t(
    [
      "% Données de la lettre, écrites par l'assistant d'Integris LaTeX (« Modifier avec l'assistant »).",
      '% Vous pouvez les modifier ici ; la mise en page est dans main.tex et integris-lettre.sty, que',
      "% l'assistant ne modifie jamais. Un exemple fictif gardé tel quel est signalé « À compléter »",
      '% en haut du PDF.',
    ].join('\n'),
    [
      '% Letter data, written by the Integris LaTeX wizard ("Edit with the wizard"). You may edit',
      '% them here; the layout is in main.tex and integris-lettre.sty, which the wizard never',
      '% changes. A fictitious sample kept as is is flagged "To complete" at the top of the PDF.',
    ].join('\n'),
  ),
  palette: t(
    '% Couleurs : vertor, nuit, bordeaux, noiretblanc, terre, canard, prune, olive, ardoise,\n% indigo, sahel, cacao, ou perso avec les trois couleurs suivantes (hexadécimal)',
    '% Colours: vertor, nuit, bordeaux, noiretblanc, terre, canard, prune, olive, ardoise,\n% indigo, sahel, cacao, or perso with the three colours below (hexadecimal)',
  ),
  motivation: t(
    '% Motivations : deux ou trois paragraphes, chacun dans \\Paragraphe{…}',
    '% Motivations: two or three paragraphs, each in \\Paragraphe{…}',
  ),
  strengths: t(
    '% Points forts (barre latérale) : \\PointFort{…}, trois au plus',
    '% Strengths (sidebar): \\PointFort{…}, three at most',
  ),
  enclosures: t('% Pièces jointes : \\PieceJointe{…}', '% Enclosures: \\PieceJointe{…}'),
};

/** lettre-donnees.tex: macros and lists, commented, then its fingerprint. */
export function writeLetterData({ data, header, samples }: LetterDataFileInput): string {
  const { language } = header;
  const colors = paletteColors(data.palette);
  const custom = data.palette.kind === 'custom';
  const field = (name: LetterTextField) => {
    // An empty signature is the name: never a sample.
    const value =
      fieldValue(data, name) ?? (name === 'signature' ? '\\Nom' : (samples.get(name) ?? ''));
    return `\\renewcommand{\\${LETTER_FIELD_MACROS[name]}}{${value}}`;
  };
  const group = (fr: string, en: string, fields: readonly LetterTextField[]) => [
    '',
    language === 'fr' ? `% ${fr}` : `% ${en}`,
    ...fields.map(field),
  ];
  const list = (name: LetterList) => [
    '',
    COMMENTS[name][language],
    `\\IntegrisDonnees{${name}}{`,
    (listLatex(data, name) ?? samples.get(name) ?? '').trim(),
    '}',
  ];
  const body = [
    COMMENTS.intro[language],
    `% @integris-donnees ${JSON.stringify(header)}`,
    '',
    COMMENTS.palette[language],
    `\\renewcommand{\\IntegrisPalette}{${custom ? 'perso' : (data.palette as { id: string }).id}} % @field palette`,
    ...(custom
      ? [
          `\\renewcommand{\\IntegrisCouleurPrincipale}{${colors.primary}}`,
          `\\renewcommand{\\IntegrisCouleurAccent}{${colors.accent}}`,
          `\\renewcommand{\\IntegrisCouleurSurAccent}{${textOn(colors.accent) === 'white' ? 'FFFFFF' : '1A1A1A'}}`,
        ]
      : []),
    ...group('Expéditeur', 'Sender', ['author', 'city', 'phone', 'email']),
    ...group('Destinataire', 'Addressee', ['recipient', 'company', 'department', 'companyAddress']),
    ...group('Poste visé, date et disponibilité', 'Position, date and availability', [
      'jobTitle',
      'date',
      'availability',
    ]),
    ...list('strengths'),
    ...group("Formule d'appel et accroche", 'Salutation and opening', ['salutation', 'summary']),
    ...list('motivation'),
    ...group('Formule de politesse et signature', 'Closing and signature', [
      'closing',
      'signature',
    ]),
    ...list('enclosures'),
  ].join('\n');
  return `${body}\n% @integris-empreinte ${textFingerprint(fingerprinted(body))}\n`;
}

/** lettre-exemples.tex: the samples the style compares lettre-donnees.tex with. */
export function writeLetterSamples(samples: LetterSamples, language: TemplateLanguage): string {
  const lines = [
    language === 'fr'
      ? '% Exemples fictifs du modèle : la lettre signale « À compléter » ceux que'
      : '% Fictitious samples of the template: the letter flags "To complete" those that',
    language === 'fr'
      ? '% lettre-donnees.tex garde tels quels. Ne modifiez pas ce fichier.'
      : '% lettre-donnees.tex keeps as they are. Do not edit this file.',
  ];
  for (const [key, sample] of samples) {
    if (!sample.trim() || NEVER_PENDING.includes(key)) continue;
    lines.push(`\\IntegrisDefExemple{${key}}{${sample.trim()}}`);
  }
  return `${lines.join('\n')}\n`;
}

/** The raw LaTeX of each macro and list of a letter's data file (the template's: its samples). */
export function letterSamplesOf(text: string): Map<LetterTextField | LetterList, string> {
  const code = withoutComments(text.replace(/\r\n?/g, '\n'));
  const samples = new Map<LetterTextField | LetterList, string>();
  for (const field of LETTER_TEXT_FIELDS) {
    const value = macroOf(code, LETTER_FIELD_MACROS[field]);
    if (value !== null) samples.set(field, value.trim());
  }
  for (const [name, content] of blocksOf(code).blocks) {
    if ((LETTER_LISTS as readonly string[]).includes(name))
      samples.set(name as LetterList, content.trim());
  }
  return samples;
}

/** The samples written in lettre-exemples.tex. */
export function readLetterSamples(text: string): Map<LetterTextField | LetterList, string> {
  const samples = new Map<LetterTextField | LetterList, string>();
  const keys: readonly string[] = [...LETTER_TEXT_FIELDS, ...LETTER_LISTS];
  for (const match of text.matchAll(/\\IntegrisDefExemple\{([A-Za-z]+)\}/g)) {
    const group = readGroup(text, match.index + match[0].length);
    if (group && keys.includes(match[1]!))
      samples.set(match[1] as LetterTextField | LetterList, group.content.trim());
  }
  return samples;
}

function macroOf(code: string, name: string): string | null {
  const match = new RegExp(`\\\\renewcommand\\{\\\\${name}\\}`).exec(code);
  return match ? (readGroup(code, match.index + match[0].length)?.content ?? null) : null;
}

function blocksOf(code: string): { blocks: Map<string, string>; broken: boolean } {
  const blocks = new Map<string, string>();
  let broken = false;
  for (const match of code.matchAll(/\\IntegrisDonnees\{([A-Za-z]+)\}/g)) {
    const group = readGroup(code, match.index + match[0].length);
    if (group) blocks.set(match[1]!, group.content);
    else broken = true;
  }
  return { blocks, broken };
}

export type LetterDataStatus = 'intact' | 'modified' | 'unreadable';

export interface LetterDataReading {
  status: LetterDataStatus;
  header: LetterDataHeader | null;
  data: LetterData;
  pending: LetterPending[];
  fingerprint: string;
}

/** Reads lettre-donnees.tex back for the wizard, comparing it with the template's samples. */
export function readLetterData(text: string, samples: LetterSamples): LetterDataReading {
  const source = text.replace(/\r\n?/g, '\n');
  const fingerprint = textFingerprint(fingerprinted(source));
  const written = FINGERPRINT_LINE.exec(source)?.[1];
  let unreadable = false;
  let header: LetterDataHeader | null = null;
  try {
    const parsed = letterDataHeaderSchema.safeParse(
      JSON.parse(HEADER_LINE.exec(source)?.[1] ?? ''),
    );
    if (parsed.success) header = parsed.data;
  } catch {
    // Missing or broken header: the language is unknown.
  }
  if (!header) unreadable = true;

  const code = withoutComments(source);
  const pending: LetterPending[] = [];
  const draft: LetterDataInput = { kind: 'letter' };
  const isSample = (key: LetterPending, value: string) => {
    const sample = samples.get(key);
    return (
      sample !== undefined &&
      sample.trim() !== '' &&
      !NEVER_PENDING.includes(key) &&
      normalizeLatex(value) === normalizeLatex(sample)
    );
  };
  const plain = (value: string) => {
    const read = plainText(value);
    if (read.foreign) unreadable = true;
    return read.text;
  };

  for (const field of LETTER_TEXT_FIELDS) {
    const value = macroOf(code, LETTER_FIELD_MACROS[field]);
    if (value === null) {
      unreadable = true;
      continue;
    }
    if (isSample(field, value)) {
      pending.push(field);
      continue;
    }
    if (field === 'signature' && value.trim() === '\\Nom') continue;
    draft[field] = plain(value);
  }

  const palette = macroOf(code, 'IntegrisPalette')?.trim();
  if (palette === 'perso') {
    const parsed = cvPaletteSchema.safeParse({
      kind: 'custom',
      primary: macroOf(code, 'IntegrisCouleurPrincipale')?.trim(),
      accent: macroOf(code, 'IntegrisCouleurAccent')?.trim(),
    });
    if (parsed.success) draft.palette = parsed.data;
    else unreadable = true;
  } else if (palette) {
    const parsed = cvPaletteSchema.safeParse({ kind: 'preset', id: palette });
    if (parsed.success) draft.palette = parsed.data;
    else unreadable = true;
  }

  const { blocks, broken } = blocksOf(code);
  if (broken) unreadable = true;
  for (const list of LETTER_LISTS) {
    const content = blocks.get(list);
    if (content === undefined) {
      unreadable = true;
      continue;
    }
    if (isSample(list, content)) {
      pending.push(list);
      continue;
    }
    const { calls, foreign } = readCalls(content, { [LETTER_LIST_MACROS[list]]: 1 });
    if (foreign) unreadable = true;
    draft[list] = calls.slice(0, LETTER_LIST_MAX[list]).map((call) => plain(call.args[0]!));
  }

  const parsed = letterDataSchema.safeParse(draft);
  if (!parsed.success) unreadable = true;
  return {
    status: unreadable ? 'unreadable' : written === fingerprint ? 'intact' : 'modified',
    header,
    data: parsed.success ? parsed.data : emptyLetter(),
    pending,
    fingerprint,
  };
}

/** What still holds the template's sample, from the wizard's data (empty fields and lists). */
export function letterPendingOf(data: LetterData, samples?: LetterSamples): LetterPending[] {
  const has = (key: LetterPending) => !samples || Boolean(samples.get(key)?.trim());
  return [
    ...LETTER_TEXT_FIELDS.filter(
      (field) =>
        !NEVER_PENDING.includes(field) &&
        has(field) &&
        !cleanFieldValue(data[field], letterFieldMax(field)),
    ),
    ...LETTER_LISTS.filter(
      (list) => has(list) && !data[list].some((item) => cleanFieldValue(item, letterItemMax(list))),
    ),
  ];
}
