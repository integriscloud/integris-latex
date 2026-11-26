import { z } from 'zod';
import {
  CV_SECTIONS,
  type CvSection,
  cleanFieldValue,
  escapeLatex,
  templateFieldMax,
  type TemplateField,
  type TemplateFieldValues,
  type TemplateLanguage,
} from './templates.js';

// CVs of family 2 (docs/spec.md, "Lot Perfectionnement V1"): a style, and the sections chosen in
// the wizard, pre-filled with the editable samples of the common library (_commun/cv/).

type Text = Record<TemplateLanguage, string>;
const t = (fr: string, en: string): Text => ({ fr, en });

/** Sample person of a CV: an experienced professional, an academic, or a first job seeker. */
export const CV_SAMPLES = ['standard', 'academique', 'debutant'] as const;
export type CvSample = (typeof CV_SAMPLES)[number];

/** Layout of a CV style, from its `modele.json` (`cv` key). */
export const cvLayoutSchema = z.object({
  sample: z.enum(CV_SAMPLES),
  /** Sections the style puts in its side column, in that order (none: one column). */
  aside: z.array(z.enum(CV_SECTIONS)).default([]),
  /** Laid out for applicant tracking systems: the wizard advises removing the photo. */
  ats: z.boolean().default(false),
  fontSize: z.union([z.literal(10), z.literal(11)]).default(10),
  /**
   * Fictitious person of the sample (decision of the 25th of November 2026: about half the CVs
   * feminine, half masculine): first name then family name, and the gender of the job titles.
   */
  person: z
    .object({
      name: z.string().min(3).max(60),
      gender: z.enum(['f', 'm']),
    })
    .default({ name: 'Prénom NOM', gender: 'm' }),
});
export type CvLayout = z.infer<typeof cvLayoutSchema>;

/** Sections of each sample, in the order of the main column. */
const SAMPLE_SECTIONS: Record<CvSample, readonly CvSection[]> = {
  standard: ['experience', 'education', 'skills', 'languages', 'interests', 'references'],
  academique: [
    'experience',
    'education',
    'publications',
    'skills',
    'languages',
    'interests',
    'references',
  ],
  debutant: ['education', 'experience', 'skills', 'languages', 'interests', 'references'],
};

/** Sections a CV template offers in the wizard. */
export function cvSectionsOf(sample: CvSample): readonly CvSection[] {
  return SAMPLE_SECTIONS[sample];
}

/** File of each section in the project. */
const SECTION_FILES: Record<CvSection, string> = {
  experience: 'experience',
  education: 'formation',
  skills: 'competences',
  languages: 'langues',
  interests: 'interets',
  references: 'references',
  publications: 'publications',
};

const SECTION_TITLES: Record<CvSection, Text> = {
  experience: t('Expérience professionnelle', 'Professional experience'),
  education: t('Formation', 'Education'),
  skills: t('Compétences', 'Skills'),
  languages: t('Langues', 'Languages'),
  interests: t("Centres d'intérêt", 'Interests'),
  references: t('Références', 'References'),
  publications: t('Publications', 'Publications'),
};

/** Titles that depend on the sample person. */
const SAMPLE_TITLES: Partial<Record<CvSample, Partial<Record<CvSection, Text>>>> = {
  academique: { experience: t('Postes et fonctions', 'Academic positions') },
  debutant: { experience: t('Stages et expériences', 'Internships and experience') },
};

/** Contact macros of a CV, in the order of main.tex. */
const CV_MACROS: readonly [TemplateField, string][] = [
  ['author', 'Nom'],
  ['jobTitle', 'TitreVise'],
  ['phone', 'Telephone'],
  ['email', 'Courriel'],
  ['city', 'Ville'],
  ['website', 'SiteWeb'],
];

/** "Aïcha TIENDRÉBÉOGO" → given name "Aïcha", family name "TIENDRÉBÉOGO". */
function splitName(name: string): { given: string; family: string } {
  const [given = '', ...family] = name.trim().split(/\s+/);
  return { given, family: family.join(' ') };
}

/** Lower-case ASCII of a name, for the sample email and web address. */
const plain = (value: string) =>
  value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

/** Sample contact details of the CV's person. */
function sampleContacts(person: CvLayout['person'], language: TemplateLanguage) {
  const { given, family } = splitName(person.name);
  // Initial and family name, short enough for a narrow column: a.kambou, akambou.
  const handle = [plain(given).slice(0, family ? 1 : undefined), plain(family)].filter(Boolean);
  return {
    author: person.name,
    phone: '+226 70 00 00 00',
    email: `${handle.join('.')}@${language === 'fr' ? 'exemple' : 'example'}.com`,
    city: 'Ouagadougou, Burkina Faso',
    website: `linkedin.com/in/${handle.join('')}`,
    /** As written in a .bib file: "FAMILY, Given". */
    bibName: family ? `${family}, ${given}` : given,
  };
}

/** Owner of the sample publications in the library, replaced by the CV's person. */
const BIB_OWNER: Text = t('NOM, Prénom', 'LAST, First');

/** Photo of a CV in the project; the library's sample is `cv/photo.jpg`. */
export const CV_PHOTO = 'photo.jpg';
export const CV_SAMPLE_PHOTO = 'cv/photo.jpg';

/** Sections of a CV as chosen in the wizard (all those of the sample by default). */
export function chosenCvSections(
  layout: CvLayout,
  values: TemplateFieldValues,
): readonly CvSection[] {
  const offered = SAMPLE_SECTIONS[layout.sample];
  return values.sections ? offered.filter((id) => values.sections!.includes(id)) : offered;
}

export interface CvAssemblyInput {
  language: TemplateLanguage;
  templateName: string;
  style: string;
  layout: CvLayout;
  /** Fields the style shows (`modele.json`), marked for the wizard. */
  fields: readonly TemplateField[];
  styleFiles: ReadonlyMap<string, string>;
  /** Slots of `_commun/cv/<language>.tex`. */
  slots: ReadonlyMap<string, string>;
  common: ReadonlyMap<string, string>;
  values: TemplateFieldValues;
}

/** Files of a CV project (texts; the photo is copied from the library by the caller). */
export function assembleCv(input: CvAssemblyInput): Map<string, string> {
  const { language, layout, slots, values } = input;
  const lang = (text: Text) => text[language];
  const sample = layout.sample;
  const gender = layout.person.gender;
  // The person's gender first (feminine job titles), then the sample, then the common text.
  const slot = (name: string) =>
    slots.get(`${name}--${sample}--${gender}`) ??
    slots.get(`${name}--${sample}`) ??
    slots.get(name) ??
    '';
  const given = (field: TemplateField) => {
    const value = values[field as keyof TemplateFieldValues];
    const clean = typeof value === 'string' ? cleanFieldValue(value, templateFieldMax(field)) : '';
    return clean || null;
  };
  const contacts = sampleContacts(layout.person, language);
  const sections = chosenCvSections(layout, values);
  const withPhoto = values.photo !== false;
  const marked = new Set<TemplateField>([
    ...input.fields,
    'author',
    'jobTitle',
    'summary',
    'phone',
    'email',
    'city',
    'website',
  ]);

  const files = new Map<string, string>();
  for (const [path, content] of input.styleFiles) files.set(path, content);
  files.set('integris-cvbase.sty', input.common.get('cv/integris-cvbase.sty') ?? '');

  for (const id of sections) {
    const title = lang(SAMPLE_TITLES[sample]?.[id] ?? SECTION_TITLES[id]);
    const content = id === 'publications' ? '\\nocite{*}\n\\IntegrisPublications' : slot(id);
    files.set(
      `rubriques/${SECTION_FILES[id]}.tex`,
      `\\Rubrique[${id}]{${title}}\n${content.trim()}\n`,
    );
  }
  const publications = sections.includes('publications');
  if (publications) {
    // The sample's owner is the CV's person ("NOM, Prénom" in the library).
    const bib =
      input.common.get(`cv/publications-${language}.bib`) ??
      input.common.get('cv/publications.bib') ??
      '';
    files.set('publications.bib', bib.replaceAll(BIB_OWNER[language], contacts.bibName));
  }

  const fieldLines = CV_MACROS.map(([field, macro]) => {
    const raw = given(field);
    const sampleValue =
      field === 'jobTitle' ? slot('titre') : contacts[field as keyof typeof contacts];
    const value = raw === null ? sampleValue : escapeLatex(raw);
    return `\\newcommand{\\${macro}}{${value}}${marked.has(field) ? ` % @field ${field}` : ''}`;
  });

  const aside = sections.filter((id) => layout.aside.includes(id));
  const main = sections.filter((id) => !layout.aside.includes(id));
  const inputs = (ids: readonly CvSection[]) =>
    ids.map((id) => `\\input{rubriques/${SECTION_FILES[id]}}`);
  const body = [
    '\\begin{IntegrisCV}',
    ...(layout.aside.length
      ? ['\\begin{IntegrisLaterale}', ...inputs(aside), '\\end{IntegrisLaterale}']
      : []),
    '\\begin{IntegrisPrincipale}',
    ...inputs(main),
    '\\end{IntegrisPrincipale}',
    '\\end{IntegrisCV}',
  ];

  files.set(
    'main.tex',
    [
      `% Modèle « ${input.templateName} » d'Integris LaTeX : CV.`,
      `% Assemblé par l'assistant de démarrage : la mise en page est dans ${input.style}.sty, chaque`,
      '% rubrique dans un fichier de rubriques/ (retirez sa ligne \\input pour la retirer).',
      `% @integris-style ${input.style}`,
      '% @integris-category cv',
      `% @integris-cv ${JSON.stringify(layout)}`,
      `% @integris-fields ${input.fields.join(' ')}`,
      `\\documentclass[${layout.fontSize}pt,a4paper]{article}`,
      '',
      '% Couleurs du CV : vertor (vert et or), nuit (bleu nuit), bordeaux ou noiretblanc',
      `\\newcommand{\\IntegrisPalette}{${values.palette ?? 'vertor'}} % @field palette`,
      '',
      `\\usepackage[${language === 'fr' ? 'french' : 'english'}]{babel}`,
      ...(publications
        ? [
            '% Publications : publications.bib, les plus récentes en premier',
            '\\usepackage[backend=bibtex, style=numeric, sorting=ydnt, maxbibnames=99, defernumbers=true]{biblatex}',
            '\\addbibresource{publications.bib} % @field publications',
          ]
        : []),
      '\\usepackage{integris-cvbase}',
      `\\usepackage{${input.style}}`,
      '',
      "% Vos coordonnées (remplies par l'assistant ; modifiables ici)",
      ...fieldLines,
      '% Photo au format portrait 3:4 : remplacez photo.jpg par la vôtre (même nom), ou laissez',
      '% les accolades vides pour un CV sans photo.',
      `\\newcommand{\\Photo}{${withPhoto ? CV_PHOTO : ''}} % @field photo`,
      "% Rubriques choisies dans l'assistant (voir les \\input ci-dessous)",
      `\\newcommand{\\IntegrisRubriques}{${sections.join(',')}} % @field sections`,
      ...(layout.ats
        ? [
            '% Mise en page lisible par les logiciels de recrutement : une colonne, ni tableau ni icône.',
            '\\newcommand{\\IntegrisLecturePlateformes}{oui} % @field ats',
          ]
        : []),
      '% Accroche : deux ou trois phrases sur votre profil et ce que vous recherchez',
      `\\newcommand{\\Accroche}{${given('summary') === null ? slot('accroche').trim() : escapeLatex(given('summary')!)}} % @field summary`,
      '',
      '\\begin{document}',
      '',
      ...body,
      '',
      '\\end{document}',
      '',
    ].join('\n'),
  );
  return files;
}

/** Binary files of a CV, as [path in the project, path in the library]. */
export function cvBinaries(values: TemplateFieldValues): [string, string][] {
  return values.photo === false ? [] : [[CV_PHOTO, CV_SAMPLE_PHOTO]];
}
