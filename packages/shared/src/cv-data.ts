import { z } from 'zod';
import { cvPaletteSchema, DEFAULT_CV_PALETTE, paletteColors, textOn } from './palettes.js';
import {
  CV_SECTIONS,
  type CvSection,
  cleanFieldValue,
  escapeLatex,
  TEMPLATE_FIELD_MAX,
  TEMPLATE_SUMMARY_MAX,
  type TemplateLanguage,
} from './templates.js';

// Data of a CV made with the wizard v2 (docs/spec.md, "Lot Perfectionnement V1", point 3 bis):
// the wizard only writes cv-donnees.tex (macros and lists), main.tex keeps the layout. The file is
// read back when the wizard is reopened from the project; a fingerprint on its last line tells
// whether it was edited by hand since the wizard wrote it.

/** Data file of a CV project, and the samples it is compared with ("À compléter"). */
export const CV_DATA_FILE = 'cv-donnees.tex';
export const CV_SAMPLES_FILE = 'cv-exemples.tex';

/** Text fields of a CV: identity, contact details and summary. */
export const CV_TEXT_FIELDS = [
  'author',
  'jobTitle',
  'phone',
  'email',
  'city',
  'website',
  'summary',
] as const;
export type CvTextField = (typeof CV_TEXT_FIELDS)[number];

/** Macro of each text field in cv-donnees.tex. */
export const CV_FIELD_MACROS: Record<CvTextField, string> = {
  author: 'Nom',
  jobTitle: 'TitreVise',
  phone: 'Telephone',
  email: 'Courriel',
  city: 'Ville',
  website: 'SiteWeb',
  summary: 'Accroche',
};

/** Sections whose content the wizard writes (publications stay in publications.bib). */
export const CV_DATA_SECTIONS = [
  'experience',
  'education',
  'skills',
  'languages',
  'interests',
  'references',
] as const satisfies readonly CvSection[];
export type CvDataSection = (typeof CV_DATA_SECTIONS)[number];

/** Largest number of items per list, and of missions or details per entry (one screen). */
export const CV_LIST_MAX = {
  experience: 10,
  education: 10,
  skills: 20,
  languages: 10,
  interests: 10,
  references: 3,
} as const satisfies Record<CvDataSection, number>;
export const CV_ENTRY_DETAILS_MAX = 3;

const line = z.string().max(TEMPLATE_FIELD_MAX);
const level = z.number().int().min(1).max(5);

/** An experience or a degree: title (job or degree), organisation, place, dates, details. */
export const cvEntrySchema = z.object({
  title: line,
  organisation: line.default(''),
  place: line.default(''),
  start: line.default(''),
  end: line.default(''),
  /** Current job or studies: the end date is "today". */
  current: z.boolean().default(false),
  details: z.array(line).max(CV_ENTRY_DETAILS_MAX).default([]),
});
export type CvEntry = z.infer<typeof cvEntrySchema>;

export const cvSkillSchema = z.object({ name: line, level: level.default(4) });
export const cvLanguageSchema = z.object({
  name: line,
  /** Level in words ("Courant (B2)"), and from 1 to 5 for the styles that draw gauges. */
  level: line.default(''),
  score: level.default(4),
});
export const cvReferenceSchema = z.object({
  name: line,
  role: line.default(''),
  organisation: line.default(''),
  contact: line.default(''),
});

/** What the wizard collects; an empty text or list keeps the template's sample. */
export const cvDataSchema = z
  .object({
    palette: cvPaletteSchema.default(DEFAULT_CV_PALETTE),
    photo: z.boolean().default(true),
    /** Sections shown, in any order (the layout orders them); all those offered by default. */
    sections: z.array(z.enum(CV_SECTIONS)).max(CV_SECTIONS.length).optional(),
    author: line.default(''),
    jobTitle: line.default(''),
    phone: line.default(''),
    email: line.default(''),
    city: line.default(''),
    website: line.default(''),
    summary: z
      .string()
      .max(TEMPLATE_SUMMARY_MAX * 2)
      .default(''),
    experience: z.array(cvEntrySchema).max(CV_LIST_MAX.experience).default([]),
    education: z.array(cvEntrySchema).max(CV_LIST_MAX.education).default([]),
    skills: z.array(cvSkillSchema).max(CV_LIST_MAX.skills).default([]),
    languages: z.array(cvLanguageSchema).max(CV_LIST_MAX.languages).default([]),
    interests: z.array(line).max(CV_LIST_MAX.interests).default([]),
    /** None: "References available on request". */
    references: z.array(cvReferenceSchema).max(CV_LIST_MAX.references).default([]),
  })
  .strict();
export type CvData = z.infer<typeof cvDataSchema>;
export type CvDataInput = z.input<typeof cvDataSchema>;

/** Header line of cv-donnees.tex: what the wizard needs to reopen it. */
export const cvDataHeaderSchema = z.object({
  language: z.enum(['fr', 'en']),
  /** Template the project came from (its id), when known. */
  template: z.string().max(64).optional(),
});
export type CvDataHeader = z.infer<typeof cvDataHeaderSchema>;

/** Samples of a CV, as LaTeX: the text fields and the content of each data section. */
export type CvSamples = ReadonlyMap<CvTextField | CvDataSection, string>;

type Text = Record<TemplateLanguage, string>;
const t = (fr: string, en: string): Text => ({ fr, en });

const SECTION_COMMENTS: Record<CvDataSection, Text> = {
  experience: t(
    '\\Experience{poste}{organisme}{lieu}{début}{fin}{missions}, fin \\EnCours pour un poste actuel',
    '\\Experience{job}{organisation}{place}{start}{end}{tasks}, end \\EnCours for a current job',
  ),
  education: t(
    '\\Formation{diplôme}{établissement}{lieu}{début}{fin}{\\Detail{mention, mémoire…}}',
    '\\Formation{degree}{institution}{place}{start}{end}{\\Detail{honours, thesis…}}',
  ),
  skills: t('\\Competence{compétence}{niveau de 1 à 5}', '\\Competence{skill}{level from 1 to 5}'),
  languages: t(
    '\\Langue{langue}{niveau en toutes lettres}{niveau de 1 à 5}',
    '\\Langue{language}{level in words}{level from 1 to 5}',
  ),
  interests: t("\\Interet{centre d'intérêt}", '\\Interet{interest}'),
  references: t(
    '\\ReferencesSurDemande, ou \\Referent{nom}{fonction}{organisme}{téléphone, e-mail}',
    '\\ReferencesSurDemande, or \\Referent{name}{position}{organisation}{phone, e-mail}',
  ),
};

const SECTION_LABELS: Record<CvDataSection, Text> = {
  experience: t('Expérience', 'Experience'),
  education: t('Formation', 'Education'),
  skills: t('Compétences', 'Skills'),
  languages: t('Langues', 'Languages'),
  interests: t("Centres d'intérêt", 'Interests'),
  references: t('Références', 'References'),
};

const clean = (value: string, max = TEMPLATE_FIELD_MAX) => escapeLatex(cleanFieldValue(value, max));
const arg = (value: string) => `{${clean(value)}}`;

function entryLatex(entry: CvEntry, macro: 'Experience' | 'Formation'): string {
  const item = macro === 'Experience' ? 'Mission' : 'Detail';
  const details = entry.details
    .map((detail) => cleanFieldValue(detail))
    .filter(Boolean)
    .map((detail) => `\n  \\${item}{${escapeLatex(detail)}}`)
    .join('');
  const end = entry.current ? '\\EnCours' : clean(entry.end);
  return (
    `\\${macro}${arg(entry.title)}${arg(entry.organisation)}${arg(entry.place)}` +
    `${arg(entry.start)}{${end}}{${details}${details ? '\n' : ''}}`
  );
}

/** LaTeX of a section from the wizard's items, or null when it has none (the sample stays). */
function sectionLatex(data: CvData, id: CvDataSection): string | null {
  switch (id) {
    case 'experience':
    case 'education': {
      const entries = data[id].filter((entry) => cleanFieldValue(entry.title));
      if (!entries.length) return null;
      return entries
        .map((entry) => entryLatex(entry, id === 'experience' ? 'Experience' : 'Formation'))
        .join('\n');
    }
    case 'skills': {
      const items = data.skills.filter((skill) => cleanFieldValue(skill.name));
      return items.length
        ? items.map((skill) => `\\Competence${arg(skill.name)}{${skill.level}}`).join('\n')
        : null;
    }
    case 'languages': {
      const items = data.languages.filter((item) => cleanFieldValue(item.name));
      return items.length
        ? items
            .map((item) => `\\Langue${arg(item.name)}${arg(item.level)}{${item.score}}`)
            .join('\n')
        : null;
    }
    case 'interests': {
      const items = data.interests.map((item) => cleanFieldValue(item)).filter(Boolean);
      return items.length
        ? items.map((item) => `\\Interet{${escapeLatex(item)}}`).join('\n')
        : null;
    }
    case 'references': {
      const items = data.references.filter((item) => cleanFieldValue(item.name));
      return items.length
        ? items
            .map(
              (item) =>
                `\\Referent${arg(item.name)}${arg(item.role)}${arg(item.organisation)}${arg(item.contact)}`,
            )
            .join('\n')
        : null;
    }
  }
}

/** Value of a text field: the wizard's, escaped, or the sample. */
function fieldLatex(data: CvData, field: CvTextField, samples: CvSamples): string {
  const max = field === 'summary' ? TEMPLATE_SUMMARY_MAX : TEMPLATE_FIELD_MAX;
  const value = cleanFieldValue(data[field], max);
  return value ? escapeLatex(value) : (samples.get(field) ?? '');
}

/**
 * Short, stable fingerprint of a text (53 bits, cyrb53): enough to tell whether cv-donnees.tex
 * changed since the wizard wrote it. Not a security measure.
 */
export function textFingerprint(text: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    h1 = Math.imul(h1 ^ code, 2654435761);
    h2 = Math.imul(h2 ^ code, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(14, '0');
}

export const FINGERPRINT_LINE = /^% @integris-empreinte ([0-9a-f]+)[ \t]*$/m;
// The header may end with a marker comment (`% @field letter` in a template's own file).
export const HEADER_LINE = /^% @integris-donnees (\{.*?\})(?:[ \t]*%.*)?[ \t]*$/m;
/** Text the fingerprint covers: everything but the fingerprint line, with Unix line ends. */
export const fingerprinted = (text: string) =>
  text.replace(/\r\n?/g, '\n').replace(FINGERPRINT_LINE, '').trimEnd();

export interface CvDataFileInput {
  data: CvData;
  header: CvDataHeader;
  /** Sections the template offers (its sample), in its order. */
  offered: readonly CvSection[];
  samples: CvSamples;
}

/** cv-donnees.tex: macros and lists, commented, then its fingerprint. */
export function writeCvData({ data, header, offered, samples }: CvDataFileInput): string {
  const { language } = header;
  const lang = (text: Text) => text[language];
  const shown = data.sections ? offered.filter((id) => data.sections!.includes(id)) : offered;
  const colors = paletteColors(data.palette);
  const custom = data.palette.kind === 'custom';
  const fields = CV_TEXT_FIELDS.map(
    (field) =>
      `\\renewcommand{\\${CV_FIELD_MACROS[field]}}{${fieldLatex(data, field, samples)}} % @field ${field}`,
  );
  const sections = CV_DATA_SECTIONS.filter((id) => offered.includes(id)).flatMap((id) => [
    '',
    `% ${lang(SECTION_LABELS[id])} : ${lang(SECTION_COMMENTS[id])}`,
    `\\IntegrisDonnees{${id}}{`,
    (sectionLatex(data, id) ?? samples.get(id) ?? '').trim(),
    '}',
  ]);
  const body = [
    language === 'fr'
      ? "% Données du CV, écrites par le formulaire d'Integris LaTeX (« Modifier avec le formulaire »)."
      : '% CV data, written by the Integris LaTeX form ("Edit with the form").',
    language === 'fr'
      ? '% Vous pouvez les modifier ici ; la mise en page est dans main.tex et dans le fichier .sty du'
      : '% You may edit them here; the layout is in main.tex and in the style .sty file, which the',
    language === 'fr'
      ? '% style, que le formulaire ne modifie jamais. Un exemple fictif gardé tel quel est signalé'
      : '% form never changes. A fictitious sample kept as is is flagged "To complete" in the PDF.',
    language === 'fr' ? '% « À compléter » dans le PDF.' : '%',
    `% @integris-donnees ${JSON.stringify(header)}`,
    '',
    language === 'fr'
      ? '% Couleurs : vertor, nuit, bordeaux, noiretblanc, terre, canard, prune, olive, ardoise,'
      : '% Colours: vertor, nuit, bordeaux, noiretblanc, terre, canard, prune, olive, ardoise,',
    language === 'fr'
      ? '% indigo, sahel, cacao, ou perso avec les trois couleurs suivantes (hexadécimal)'
      : '% indigo, sahel, cacao, or perso with the three colours below (hexadecimal)',
    `\\renewcommand{\\IntegrisPalette}{${custom ? 'perso' : (data.palette as { id: string }).id}} % @field palette`,
    ...(custom
      ? [
          `\\renewcommand{\\IntegrisCouleurPrincipale}{${colors.primary}}`,
          `\\renewcommand{\\IntegrisCouleurAccent}{${colors.accent}}`,
          `\\renewcommand{\\IntegrisCouleurSurAccent}{${textOn(colors.accent) === 'white' ? 'FFFFFF' : '1A1A1A'}}`,
        ]
      : []),
    language === 'fr'
      ? '% Photo au format portrait 3:4 (photo.jpg), ou vide pour un CV sans photo'
      : '% Portrait photo, 3:4 (photo.jpg), or empty for a CV without a photo',
    `\\renewcommand{\\Photo}{${data.photo ? 'photo.jpg' : ''}} % @field photo`,
    language === 'fr'
      ? "% Rubriques affichées, séparées par des virgules (l'ordre est celui de main.tex)"
      : '% Sections shown, separated by commas (main.tex sets their order)',
    `\\renewcommand{\\IntegrisRubriques}{${shown.join(',')}} % @field sections`,
    '',
    language === 'fr'
      ? '% Identité, coordonnées et accroche'
      : '% Identity, contact details and summary',
    ...fields,
    ...sections,
  ].join('\n');
  return `${body}\n% @integris-empreinte ${textFingerprint(fingerprinted(body))}\n`;
}

/** cv-exemples.tex: the samples, compared by the CV engine with cv-donnees.tex. */
export function writeCvSamples(
  samples: CvSamples,
  offered: readonly CvSection[],
  language: TemplateLanguage,
): string {
  const lines = [
    language === 'fr'
      ? '% Exemples fictifs du modèle : le moteur des CV signale « À compléter » ceux que'
      : '% Fictitious samples of the template: the CV engine flags "To complete" those that',
    language === 'fr'
      ? '% cv-donnees.tex garde tels quels. Ne modifiez pas ce fichier.'
      : '% cv-donnees.tex keeps as they are. Do not edit this file.',
  ];
  for (const field of CV_TEXT_FIELDS) {
    const sample = samples.get(field);
    if (sample) lines.push(`\\IntegrisDefExemple{${field}}{${sample}}`);
  }
  // References on request are no fictitious content: never flagged.
  for (const id of CV_DATA_SECTIONS.filter(
    (item) => offered.includes(item) && item !== 'references',
  )) {
    const sample = samples.get(id);
    if (sample) lines.push(`\\IntegrisDefExemple{${id}}{`, sample.trim(), '}');
  }
  return `${lines.join('\n')}\n`;
}

// ---------------------------------------------------------------- Reading back

/** Text without its LaTeX comments (an escaped \% stays). */
export function withoutComments(text: string): string {
  return text
    .split('\n')
    .map((item) => item.replace(/(^|[^\\])%.*$/, '$1'))
    .join('\n');
}

/** Same LaTeX for the engine: comments dropped, white space collapsed. */
export const normalizeLatex = (text: string) => withoutComments(text).replace(/\s+/g, ' ').trim();

/** Reads `{…}` at `index` (spaces before it skipped): its content and the index after it. */
export function readGroup(text: string, index: number): { content: string; next: number } | null {
  let position = index;
  while (position < text.length && /\s/.test(text[position]!)) position += 1;
  if (text[position] !== '{') return null;
  let depth = 0;
  for (let cursor = position; cursor < text.length; cursor += 1) {
    const char = text[cursor];
    if (char === '\\') {
      cursor += 1;
      continue;
    }
    if (char === '{') depth += 1;
    else if (char === '}') {
      depth -= 1;
      if (depth === 0) return { content: text.slice(position + 1, cursor), next: cursor + 1 };
    }
  }
  return null;
}

function readGroups(text: string, index: number, count: number) {
  const groups: string[] = [];
  let next = index;
  for (let item = 0; item < count; item += 1) {
    const group = readGroup(text, next);
    if (!group) return null;
    groups.push(group.content);
    next = group.next;
  }
  return { groups, next };
}

// Spaces first: a tilde the user typed comes back from \textasciitilde{}, never as a space.
const UNESCAPES: [RegExp, string][] = [
  [/\\,/g, ' '],
  [/~/g, ' '],
  [/\\textbackslash\{\}/g, '\\'],
  [/\\textasciicircum\{\}/g, '^'],
  [/\\textasciitilde\{\}/g, '~'],
  [/\\([{}$&#_%])/g, '$1'],
];

/** Plain text of a LaTeX value, and whether it used anything but escaped characters. */
export function plainText(latex: string): { text: string; foreign: boolean } {
  const escapes = /\\textbackslash\{\}|\\textasciicircum\{\}|\\textasciitilde\{\}|\\[{}$&#_%,]/g;
  // Anything else than an escaped character was not written by the wizard: kept as text, flagged.
  const foreign = /[\\{}]/.test(latex.replace(escapes, ''));
  let text = foreign
    ? latex.replace(/\\[A-Za-z@]+\s*/g, '').replace(/(^|[^\\])[{}]/g, '$1')
    : latex;
  for (const [pattern, replacement] of UNESCAPES) text = text.replace(pattern, replacement);
  return { text: text.replace(/\s+/g, ' ').trim(), foreign };
}

/** Top-level calls of a section content: `\Name{…}{…}`, in order. */
export function readCalls(
  content: string,
  arities: Record<string, number>,
): { calls: { name: string; args: string[] }[]; foreign: boolean } {
  const text = withoutComments(content);
  const calls: { name: string; args: string[] }[] = [];
  let foreign = false;
  const pattern = /\\([A-Za-z]+)/g;
  let index = 0;
  while (index < text.length) {
    pattern.lastIndex = index;
    const match = pattern.exec(text);
    if (!match) {
      if (text.slice(index).trim()) foreign = true;
      break;
    }
    if (text.slice(index, match.index).trim()) foreign = true;
    const arity = arities[match[1]!];
    if (arity === undefined) {
      foreign = true;
      index = match.index + match[0].length;
      continue;
    }
    const read = readGroups(text, match.index + match[0].length, arity);
    if (!read) {
      foreign = true;
      break;
    }
    calls.push({ name: match[1]!, args: read.groups });
    index = read.next;
  }
  return { calls, foreign };
}

export type CvDataStatus = 'intact' | 'modified' | 'unreadable';

export interface CvDataReading {
  /** intact: as the wizard wrote it; modified: edited by hand; unreadable: not fully understood. */
  status: CvDataStatus;
  header: CvDataHeader | null;
  data: CvData;
  /** Fields and shown sections still holding the template's sample ("À compléter"). */
  pending: (CvTextField | CvDataSection)[];
  /** Fingerprint of the file as read, sent back with a save to detect a concurrent edit. */
  fingerprint: string;
}

/** The samples written in cv-exemples.tex. */
export function readCvSamples(text: string): Map<CvTextField | CvDataSection, string> {
  const samples = new Map<CvTextField | CvDataSection, string>();
  const pattern = /\\IntegrisDefExemple\{([A-Za-z]+)\}/g;
  for (const match of text.matchAll(pattern)) {
    const group = readGroup(text, match.index + match[0].length);
    if (group) samples.set(match[1] as CvTextField | CvDataSection, group.content.trim());
  }
  return samples;
}

/** Reads cv-donnees.tex back for the wizard, comparing it with the samples of the template. */
export function readCvData(text: string, samples: CvSamples): CvDataReading {
  const source = text.replace(/\r\n?/g, '\n');
  const fingerprint = textFingerprint(fingerprinted(source));
  const written = FINGERPRINT_LINE.exec(source)?.[1];
  let unreadable = false;
  let header: CvDataHeader | null = null;
  try {
    const parsed = cvDataHeaderSchema.safeParse(JSON.parse(HEADER_LINE.exec(source)?.[1] ?? ''));
    if (parsed.success) header = parsed.data;
  } catch {
    // Missing or broken header: the language is unknown.
  }
  if (!header) unreadable = true;

  const code = withoutComments(source);
  const macro = (name: string): string | null => {
    const match = new RegExp(`\\\\renewcommand\\{\\\\${name}\\}`).exec(code);
    return match ? (readGroup(code, match.index + match[0].length)?.content ?? null) : null;
  };
  const pending: (CvTextField | CvDataSection)[] = [];
  const draft: CvDataInput = {};

  for (const field of CV_TEXT_FIELDS) {
    const value = macro(CV_FIELD_MACROS[field]);
    if (value === null) {
      unreadable = true;
      continue;
    }
    const sample = samples.get(field);
    if (sample !== undefined && normalizeLatex(value) === normalizeLatex(sample)) {
      pending.push(field);
      continue;
    }
    const plain = plainText(value);
    if (plain.foreign) unreadable = true;
    draft[field] = plain.text;
  }

  const palette = macro('IntegrisPalette')?.trim();
  if (palette === 'perso') {
    const parsed = cvPaletteSchema.safeParse({
      kind: 'custom',
      primary: macro('IntegrisCouleurPrincipale')?.trim(),
      accent: macro('IntegrisCouleurAccent')?.trim(),
    });
    if (parsed.success) draft.palette = parsed.data;
    else unreadable = true;
  } else if (palette) {
    const parsed = cvPaletteSchema.safeParse({ kind: 'preset', id: palette });
    if (parsed.success) draft.palette = parsed.data;
    else unreadable = true;
  }
  const photo = macro('Photo');
  if (photo !== null) draft.photo = photo.trim() !== '';
  const shown = macro('IntegrisRubriques');
  const sectionIds = (shown ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
  if (shown === null || sectionIds.some((id) => !(CV_SECTIONS as readonly string[]).includes(id)))
    unreadable = true;
  draft.sections = sectionIds.filter((id): id is CvSection =>
    (CV_SECTIONS as readonly string[]).includes(id),
  );

  const blocks = new Map<string, string>();
  for (const match of code.matchAll(/\\IntegrisDonnees\{([A-Za-z]+)\}/g)) {
    const group = readGroup(code, match.index + match[0].length);
    if (group) blocks.set(match[1]!, group.content);
    else unreadable = true;
  }
  const text1 = (value: string) => {
    const plain = plainText(value);
    if (plain.foreign) unreadable = true;
    return plain.text;
  };
  for (const id of CV_DATA_SECTIONS) {
    const content = blocks.get(id);
    if (content === undefined) continue;
    const sample = samples.get(id);
    if (sample !== undefined && normalizeLatex(content) === normalizeLatex(sample)) {
      if (draft.sections.includes(id)) pending.push(id);
      continue;
    }
    switch (id) {
      case 'experience':
      case 'education': {
        const { calls, foreign } = readCalls(content, { Experience: 6, Formation: 6 });
        if (foreign) unreadable = true;
        draft[id] = calls.slice(0, CV_LIST_MAX[id]).map(({ args }) => {
          const end = args[4]!.trim();
          const details = readCalls(args[5]!, { Mission: 1, Detail: 1 });
          if (details.foreign) unreadable = true;
          return {
            title: text1(args[0]!),
            organisation: text1(args[1]!),
            place: text1(args[2]!),
            start: text1(args[3]!),
            end: end === '\\EnCours' ? '' : text1(end),
            current: end === '\\EnCours',
            details: details.calls
              .slice(0, CV_ENTRY_DETAILS_MAX)
              .map((call) => text1(call.args[0]!)),
          };
        });
        break;
      }
      case 'skills': {
        const { calls, foreign } = readCalls(content, { Competence: 2 });
        if (foreign) unreadable = true;
        draft.skills = calls.slice(0, CV_LIST_MAX.skills).map(({ args }) => ({
          name: text1(args[0]!),
          level: scoreOf(args[1]!),
        }));
        break;
      }
      case 'languages': {
        const { calls, foreign } = readCalls(content, { Langue: 3 });
        if (foreign) unreadable = true;
        draft.languages = calls.slice(0, CV_LIST_MAX.languages).map(({ args }) => ({
          name: text1(args[0]!),
          level: text1(args[1]!),
          score: scoreOf(args[2]!),
        }));
        break;
      }
      case 'interests': {
        const { calls, foreign } = readCalls(content, { Interet: 1 });
        if (foreign) unreadable = true;
        draft.interests = calls.slice(0, CV_LIST_MAX.interests).map(({ args }) => text1(args[0]!));
        break;
      }
      case 'references': {
        const { calls, foreign } = readCalls(content, {
          ReferencesSurDemande: 0,
          Referent: 4,
          Reference: 3,
        });
        if (foreign) unreadable = true;
        draft.references = calls
          .filter((call) => call.name !== 'ReferencesSurDemande')
          .slice(0, CV_LIST_MAX.references)
          .map(({ name, args }) =>
            name === 'Referent'
              ? {
                  name: text1(args[0]!),
                  role: text1(args[1]!),
                  organisation: text1(args[2]!),
                  contact: text1(args[3]!),
                }
              : { name: text1(args[0]!), role: text1(args[1]!), contact: text1(args[2]!) },
          );
        break;
      }
    }
  }

  const parsed = cvDataSchema.safeParse(draft);
  if (!parsed.success) unreadable = true;
  return {
    status: unreadable ? 'unreadable' : written === fingerprint ? 'intact' : 'modified',
    header,
    data: parsed.success ? parsed.data : cvDataSchema.parse({}),
    pending,
    fingerprint,
  };
}

function scoreOf(value: string): number {
  const score = Number.parseInt(value.trim(), 10);
  return Number.isInteger(score) ? Math.min(5, Math.max(1, score)) : 4;
}

/** Labels of the pending items, for the list shown before a download. */
export const CV_PENDING_LABELS: Record<CvTextField | CvDataSection, Text> = {
  author: t('Nom', 'Name'),
  jobTitle: t('Titre visé', 'Job title'),
  phone: t('Téléphone', 'Phone'),
  email: t('E-mail', 'E-mail'),
  city: t('Ville', 'City'),
  website: t('Site web ou LinkedIn', 'Website or LinkedIn'),
  summary: t('Accroche', 'Summary'),
  ...SECTION_LABELS,
};
