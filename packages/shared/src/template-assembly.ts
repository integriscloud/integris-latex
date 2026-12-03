import {
  type TemplateCategory,
  type TemplateCover,
  type TemplateDomain,
  TEMPLATE_COUNTRIES,
  TEMPLATE_PROFILE_IDS,
  type TemplateField,
  type TemplateFieldValues,
  type TemplateLanguage,
  type TemplateProfileId,
  cleanFieldValue,
  escapeLatex,
} from './templates.js';
import { assembleCv, type CvLayout, cvBinaries, cvLayoutSchema } from './cv-assembly.js';
import type { CvData } from './cv-data.js';

// Assembled templates (docs/spec.md, "Lot Perfectionnement V1", point 7): a project created from
// the gallery combines the template's style, an institution profile and the sample contents of a
// domain. This module turns those parts into the project's files; it is pure (no I/O) so the
// seed, the API and the CI produce the same projects.

type Text = Record<TemplateLanguage, string>;

/** Under every profile: the profiles follow published rules, with no link to the institution. */
export const TEMPLATE_PROFILE_NOTICE: Text = {
  fr: "Selon les consignes publiées par l'établissement — modèle non officiel, sans lien avec l'établissement",
  en: 'Following the guidelines published by the institution — unofficial template, not affiliated with the institution',
};

/** One part of a document, in the order of the profile. */
export type DocumentPart =
  | { kind: 'cover' }
  | { kind: 'titlePage' }
  | { kind: 'front'; id: FrontId }
  | { kind: 'summary' }
  | { kind: 'contents' }
  | { kind: 'lists' }
  | { kind: 'arabic' }
  | { kind: 'introduction' }
  | { kind: 'chapter'; title: Text; sections: Section[]; preview?: boolean; frame?: boolean }
  | { kind: 'conclusion' }
  | { kind: 'bibliography' }
  | { kind: 'appendices' };

export type FrontId =
  | 'dedication'
  | 'acknowledgements'
  | 'foreword'
  | 'abstractFr'
  | 'abstractEn'
  | 'acronyms'
  | 'preamble';

/** A section of a chapter: its title, the sample text it takes and the guideline it follows. */
export interface Section {
  title: Text;
  slot: string;
  guide?: Text;
  numbered?: boolean;
}

export interface TemplateProfile {
  id: TemplateProfileId;
  /** Real and complete name of the institution, the same in both languages. */
  name: string;
  description: Text;
  /** Document types the profile applies to. */
  appliesTo: readonly TemplateCategory[];
  /** The profile describes a cover; preselected in the wizard when true. */
  conformingCover: boolean;
  preselectConforming: boolean;
  /** Wizard fields the profile (and its conforming cover) asks for, on top of the template's. */
  fields: readonly TemplateField[];
  /** \IntegrisProfil{…} options (integris-profil.sty). */
  settings: string;
  documentClass: 'report' | 'extreport';
  fontSize: 12 | 14;
  bibliography: 'numeric' | 'authoryear' | 'iam';
  bibliographyTitle: Text;
  parts: readonly DocumentPart[];
  /** Guidelines written at the top of main.tex. */
  rules: Text;
}

const t = (fr: string, en: string): Text => ({ fr, en });

const CHAPTER_INTRO: Section = {
  title: t('Introduction', 'Introduction'),
  slot: 'chapitre-introduction',
};
const CHAPTER_CONCLUSION: Section = {
  title: t('Conclusion', 'Conclusion'),
  slot: 'chapitre-conclusion',
};
const framed = (sections: Section[]): Section[] => [CHAPTER_INTRO, ...sections, CHAPTER_CONCLUSION];

/** The general plan of a thesis: three chapters, used by the profiles that do not impose theirs. */
const GENERAL_CHAPTERS: DocumentPart[] = [
  {
    kind: 'chapter',
    title: t(
      'Cadre théorique et revue de littérature',
      'Theoretical framework and literature review',
    ),
    sections: [
      { title: t('Concepts clés', 'Key concepts'), slot: 'revue' },
      { title: t('Travaux antérieurs', 'Previous work'), slot: 'existant' },
    ],
  },
  {
    kind: 'chapter',
    title: t('Démarche méthodologique', 'Methodology'),
    sections: [
      { title: t('Terrain et données', 'Setting and data'), slot: 'terrain' },
      { title: t('Méthode', 'Method'), slot: 'methode' },
    ],
  },
  {
    kind: 'chapter',
    title: t('Résultats et discussion', 'Results and discussion'),
    preview: true,
    sections: [
      { title: t('Résultats', 'Results'), slot: 'resultats' },
      { title: t('Discussion', 'Discussion'), slot: 'discussion' },
      { title: t('Recommandations', 'Recommendations'), slot: 'propositions' },
    ],
  },
];

/** General plans of the other document types (general profile). */
const TYPE_CHAPTERS: Partial<Record<TemplateCategory, DocumentPart[]>> = {
  'rapport-stage': [
    {
      kind: 'chapter',
      title: t("Présentation de la structure d'accueil", 'The host organisation'),
      sections: [
        { title: t("La structure d'accueil", 'The organisation'), slot: 'structure' },
        { title: t('Contexte du stage', 'Context of the internship'), slot: 'existant' },
      ],
    },
    {
      kind: 'chapter',
      title: t('Déroulement du stage', 'Course of the internship'),
      sections: [
        { title: t('Démarche suivie', 'Approach'), slot: 'methode' },
        { title: t('Missions réalisées', 'Tasks carried out'), slot: 'realisation' },
      ],
    },
    {
      kind: 'chapter',
      title: t('Résultats et bilan du stage', 'Results and review of the internship'),
      preview: true,
      sections: [
        { title: t('Résultats', 'Results'), slot: 'resultats' },
        { title: t('Bilan', 'Review'), slot: 'bilan' },
        { title: t('Recommandations', 'Recommendations'), slot: 'propositions' },
      ],
    },
  ],
  'rapport-projet': [
    {
      kind: 'chapter',
      title: t('Contexte et objectifs du projet', 'Context and objectives of the project'),
      sections: [
        { title: t('Problème posé', 'Problem'), slot: 'problematique' },
        { title: t('Existant', 'Current situation'), slot: 'existant' },
      ],
    },
    {
      kind: 'chapter',
      title: t('Analyse et conception', 'Analysis and design'),
      sections: [
        { title: t('Solutions étudiées', 'Solutions considered'), slot: 'solutions' },
        { title: t('Conception', 'Design'), slot: 'conception' },
      ],
    },
    {
      kind: 'chapter',
      title: t('Réalisation et résultats', 'Implementation and results'),
      preview: true,
      sections: [
        { title: t('Réalisation', 'Implementation'), slot: 'realisation' },
        { title: t('Résultats', 'Results'), slot: 'resultats' },
      ],
    },
    {
      kind: 'chapter',
      title: t('Bilan du projet', 'Project review'),
      sections: [
        { title: t('Bilan', 'Review'), slot: 'bilan' },
        { title: t('Perspectives', 'Outlook'), slot: 'propositions' },
      ],
    },
  ],
  these: [
    {
      kind: 'chapter',
      title: t("État de l'art", 'State of the art'),
      sections: [
        { title: t('Concepts et modèles', 'Concepts and models'), slot: 'revue' },
        { title: t('Travaux antérieurs', 'Previous work'), slot: 'existant' },
      ],
    },
    {
      kind: 'chapter',
      title: t('Matériel et méthodes', 'Materials and methods'),
      sections: [
        { title: t("Terrain d'étude", 'Study area'), slot: 'terrain' },
        { title: t('Méthodes', 'Methods'), slot: 'methode' },
      ],
    },
    {
      kind: 'chapter',
      title: t('Modélisation', 'Modelling'),
      sections: [
        { title: t('Choix du modèle', 'Choice of the model'), slot: 'solutions' },
        { title: t('Mise en œuvre', 'Implementation'), slot: 'conception' },
      ],
    },
    {
      kind: 'chapter',
      title: t('Résultats', 'Results'),
      preview: true,
      sections: [
        { title: t('Résultats', 'Results'), slot: 'resultats' },
        { title: t('Validation', 'Validation'), slot: 'realisation' },
      ],
    },
    {
      kind: 'chapter',
      title: t('Discussion générale', 'General discussion'),
      sections: [
        { title: t('Discussion', 'Discussion'), slot: 'discussion' },
        { title: t('Recommandations', 'Recommendations'), slot: 'propositions' },
      ],
    },
  ],
};

/**
 * Research protocol (docs/catalogue-modeles.md): I. problem, II. approach, III. coherence table,
 * IV. detailed outline, with the presentation of the chosen profile.
 */
const PROTOCOL_PARTS: DocumentPart[] = [
  { kind: 'cover' },
  { kind: 'contents' },
  { kind: 'arabic' },
  {
    kind: 'chapter',
    title: t('Problématique', 'Research problem'),
    sections: [
      { title: t('Contexte et justification', 'Context and rationale'), slot: 'contexte' },
      { title: t('Questions de recherche', 'Research questions'), slot: 'questions' },
      { title: t('Objectifs', 'Objectives'), slot: 'objectifs' },
      { title: t('Hypothèses', 'Hypotheses'), slot: 'hypotheses' },
    ],
  },
  {
    kind: 'chapter',
    title: t('Démarche méthodologique envisagée', 'Planned methodology'),
    sections: [
      { title: t("Terrain et population d'étude", 'Setting and population'), slot: 'terrain' },
      { title: t('Méthode', 'Method'), slot: 'methode' },
    ],
  },
  {
    kind: 'chapter',
    title: t('Tableau de cohérence', 'Coherence table'),
    preview: true,
    sections: [
      {
        title: t('Questions, objectifs et hypothèses', 'Questions, objectives and hypotheses'),
        slot: 'coherence',
        numbered: false,
      },
    ],
  },
  {
    kind: 'chapter',
    title: t('Plan détaillé', 'Detailed outline'),
    sections: [
      {
        title: t('Plan provisoire du mémoire', 'Provisional outline of the thesis'),
        slot: 'plan-detaille',
        numbered: false,
      },
    ],
  },
  { kind: 'bibliography' },
];

/** Parts of a document of a type with a profile: its plan, or the type's own structure. */
export function partsFor(profile: TemplateProfile, category: string): readonly DocumentPart[] {
  if (category === 'page-de-garde') return [{ kind: 'cover' }];
  if (category === 'protocole') return PROTOCOL_PARTS;
  const chapters = profile.id === 'burkina' ? TYPE_CHAPTERS[category as TemplateCategory] : null;
  if (!chapters) return profile.parts;
  return profile.parts.flatMap((part) =>
    part.kind !== 'chapter'
      ? [part]
      : part === profile.parts.find((item) => item.kind === 'chapter')
        ? chapters
        : [],
  );
}

export const TEMPLATE_PROFILES: readonly TemplateProfile[] = [
  {
    id: 'burkina',
    name: 'Norme générale Burkina',
    description: t(
      'Règles communes des établissements du Burkina Faso : pages liminaires en chiffres romains, sommaire au début, table des matières détaillée à la fin, 12 pt, interligne 1,5, marges de 2,5 cm.',
      'Common rules of institutions in Burkina Faso: front matter in Roman numerals, short contents at the start, detailed contents at the end, 12 pt, 1.5 line spacing, 2.5 cm margins.',
    ),
    appliesTo: [
      'memoire-licence',
      'memoire-master',
      'memoire',
      'rapport-stage',
      'rapport-projet',
      'rapport',
      'these',
      'page-de-garde',
      'protocole',
    ],
    conformingCover: true,
    preselectConforming: false,
    fields: [
      'ministry',
      'school',
      'company',
      'mentor',
      'mentorRole',
      'supervisorRole',
      'country',
      'motto',
    ],
    settings:
      'chapitre=style, numerotation=style, flottants=chapitre, legende=deuxpoints, interligne=1.5, marges={margin=2.5cm}, tdm-niveaux=3',
    documentClass: 'report',
    fontSize: 12,
    bibliography: 'authoryear',
    bibliographyTitle: t('Bibliographie', 'References'),
    parts: [
      { kind: 'cover' },
      { kind: 'front', id: 'dedication' },
      { kind: 'front', id: 'acknowledgements' },
      { kind: 'front', id: 'foreword' },
      { kind: 'front', id: 'abstractFr' },
      { kind: 'front', id: 'abstractEn' },
      { kind: 'summary' },
      { kind: 'lists' },
      { kind: 'front', id: 'acronyms' },
      { kind: 'arabic' },
      { kind: 'introduction' },
      ...GENERAL_CHAPTERS,
      { kind: 'conclusion' },
      { kind: 'bibliography' },
      { kind: 'contents' },
      { kind: 'appendices' },
    ],
    rules: t(
      "Dédicace facultative, sans référence religieuse ; avant-propos d'une page ; résumé de 250 mots au plus ; sigles par ordre alphabétique ; marges de 2,5 cm, 12 pt, interligne 1,5. Avant la soutenance, la couverture porte le nom seul ; dans la version finale, « Présenté par ».",
      'Optional dedication, with no religious reference; one-page foreword; abstract of 250 words at most; acronyms in alphabetical order; 2.5 cm margins, 12 pt, 1.5 line spacing.',
    ),
  },
  {
    id: 'esi-master',
    name: 'Université Nazi BONI – ESI – Master',
    description: t(
      'Couverture à cadre fin et grille du jury, « CHAPITRE N : TITRE », chapitres ouverts par une introduction et fermés par une conclusion numérotées, références numérotées, table des matières à la fin.',
      'Framed cover with a committee grid, "CHAPTER N: TITLE", each chapter opening with an introduction and closing with a conclusion, numbered references, contents at the end.',
    ),
    appliesTo: ['memoire-master', 'memoire', 'page-de-garde', 'protocole'],
    conformingCover: true,
    preselectConforming: true,
    fields: [
      'ministry',
      'school',
      'option',
      'internshipPeriod',
      'mentor',
      'mentorRole',
      'supervisorRole',
      'president',
      'examiner',
    ],
    settings:
      'chapitre=uneligne, majuscules=true, numerotation=decimale, flottants=chapitre, legende=deuxpoints, pied=centre, entete=aucun, tdm-niveaux=3',
    documentClass: 'report',
    fontSize: 12,
    bibliography: 'numeric',
    bibliographyTitle: t(
      'Références bibliographiques et webographiques',
      'Bibliography and web references',
    ),
    parts: [
      { kind: 'cover' },
      { kind: 'front', id: 'foreword' },
      { kind: 'front', id: 'acknowledgements' },
      { kind: 'front', id: 'abstractFr' },
      { kind: 'front', id: 'abstractEn' },
      { kind: 'summary' },
      { kind: 'lists' },
      { kind: 'front', id: 'acronyms' },
      { kind: 'arabic' },
      { kind: 'introduction' },
      {
        kind: 'chapter',
        frame: true,
        title: t('Présentation du cadre du stage', 'Internship setting'),
        sections: framed([
          { title: t("Structure d'accueil", 'Host organisation'), slot: 'structure' },
          {
            title: t('Problématique et objectifs', 'Problem and objectives'),
            slot: 'problematique',
          },
        ]),
      },
      {
        kind: 'chapter',
        frame: true,
        title: t('État de l’art et analyse', 'State of the art and analysis'),
        sections: framed([
          {
            title: t('Concepts et solutions existantes', 'Concepts and existing solutions'),
            slot: 'revue',
          },
          {
            title: t("Analyse de l'existant", 'Analysis of the current situation'),
            slot: 'existant',
          },
        ]),
      },
      {
        kind: 'chapter',
        frame: true,
        preview: true,
        title: t('Mise en œuvre et résultats', 'Implementation and results'),
        sections: framed([
          { title: t('Démarche et réalisation', 'Approach and implementation'), slot: 'methode' },
          { title: t('Résultats', 'Results'), slot: 'resultats' },
          { title: t('Discussion', 'Discussion'), slot: 'discussion' },
        ]),
      },
      { kind: 'conclusion' },
      { kind: 'bibliography' },
      { kind: 'contents' },
    ],
    rules: t(
      '« CHAPITRE N : TITRE EN MAJUSCULES », chaque chapitre sur une nouvelle page, commençant par « N.1 Introduction » et finissant par « N.x Conclusion » ; quatre niveaux de sections au plus ; figures et tableaux numérotés par chapitre ; références numérotées avec la date de consultation des sites (« visité le ») ; numéro de page centré en bas, sans en-tête.',
      '"CHAPTER N: TITLE IN CAPITALS", each chapter on a new page, opening with "N.1 Introduction" and closing with "N.x Conclusion"; at most four section levels; figures and tables numbered by chapter; numbered references with the date websites were visited; page number centred at the bottom, no header.',
    ),
  },
  {
    id: 'esi-licence',
    name: 'Université Nazi BONI – ESI – Licence (guide officiel)',
    description: t(
      'EB Garamond 14 pt, « CHAPITRE X » puis le titre, table des matières au début sur trois niveaux, plan en cinq chapitres avec les consignes du guide en commentaires, citations [n].',
      'EB Garamond 14 pt, "CHAPTER X" then the title, contents at the start on three levels, five-chapter plan with the guide’s instructions as comments, [n] citations.',
    ),
    appliesTo: ['memoire-licence', 'rapport-stage', 'memoire', 'protocole'],
    conformingCover: false,
    preselectConforming: false,
    fields: ['school', 'company', 'mentor', 'mentorRole'],
    settings:
      'chapitre=deuxlignes, majuscules=true, numerotation=decimale, flottants=continue, legende=deuxpoints, legende-numero-gras=true, legende-titre-italique=true, equations=continue, police=garamond, interligne=1.5, liminaires=centre-majuscules, tdm-niveaux=2',
    documentClass: 'extreport',
    fontSize: 14,
    bibliography: 'numeric',
    bibliographyTitle: t('Bibliographie', 'References'),
    parts: [
      { kind: 'cover' },
      { kind: 'front', id: 'foreword' },
      { kind: 'front', id: 'acknowledgements' },
      { kind: 'front', id: 'abstractFr' },
      { kind: 'front', id: 'abstractEn' },
      { kind: 'contents' },
      { kind: 'lists' },
      { kind: 'front', id: 'acronyms' },
      { kind: 'introduction' },
      { kind: 'arabic' },
      {
        kind: 'chapter',
        title: t('Présentation du contexte de stage', 'Internship context'),
        sections: framed([
          {
            title: t("L'école et la structure d'accueil", 'The school and the host organisation'),
            slot: 'structure',
            guide: t(
              "Présentez l'école, puis la structure d'accueil (missions, organisation).",
              'Present the school, then the host organisation.',
            ),
          },
          {
            title: t('Le projet', 'The project'),
            slot: 'problematique',
            guide: t(
              'Problématique, objectifs, résultats attendus.',
              'Problem, objectives, expected results.',
            ),
          },
          {
            title: t('Gestion du projet', 'Project management'),
            slot: 'objectifs',
            guide: t(
              'Acteurs du projet et planning prévisionnel.',
              'Project stakeholders and planned schedule.',
            ),
          },
        ]),
      },
      {
        kind: 'chapter',
        title: t(
          "Analyse de l'existant et démarche de résolution",
          'Analysis of the current situation and approach',
        ),
        sections: framed([
          {
            title: t("Analyse de l'existant", 'Current situation'),
            slot: 'existant',
            guide: t(
              "Décrivez l'existant et ses insuffisances.",
              'Describe the current situation and its shortcomings.',
            ),
          },
          {
            title: t('Démarche de résolution', 'Approach'),
            slot: 'methode',
            guide: t(
              'Présentez la démarche retenue pour résoudre le problème.',
              'Present the approach chosen to solve the problem.',
            ),
          },
        ]),
      },
      {
        kind: 'chapter',
        title: t('Généralités sur les solutions existantes', 'Overview of existing solutions'),
        sections: framed([
          {
            title: t('Concepts', 'Concepts'),
            slot: 'revue',
            guide: t(
              'Définissez les concepts utiles au projet.',
              'Define the concepts the project relies on.',
            ),
          },
          {
            title: t('Étude comparée des solutions', 'Comparison of solutions'),
            slot: 'solutions',
            guide: t(
              'Comparez les solutions avec des critères pondérés et justifiez le choix.',
              'Compare the solutions with weighted criteria and justify the choice.',
            ),
          },
        ]),
      },
      {
        kind: 'chapter',
        title: t(
          'Présentation détaillée des solutions retenues',
          'Detailed presentation of the chosen solutions',
        ),
        sections: framed([
          {
            title: t('Architecture', 'Architecture'),
            slot: 'conception',
            guide: t(
              'Architecture, ressources nécessaires, schéma et coût.',
              'Architecture, resources, diagram and cost.',
            ),
          },
        ]),
      },
      {
        kind: 'chapter',
        preview: true,
        title: t('Implémentation technique', 'Technical implementation'),
        sections: framed([
          {
            title: t('Installations et configurations', 'Installation and configuration'),
            slot: 'realisation',
            guide: t(
              'Installations, configurations et tests.',
              'Installation, configuration and tests.',
            ),
          },
          { title: t('Résultats des tests', 'Test results'), slot: 'resultats' },
          {
            title: t('Bilan', 'Review'),
            slot: 'bilan',
            guide: t(
              'Planning réel, écarts, limites et perspectives.',
              'Actual schedule, gaps, limits and outlook.',
            ),
          },
        ]),
      },
      { kind: 'conclusion' },
      { kind: 'bibliography' },
      { kind: 'appendices' },
    ],
    rules: t(
      "EB Garamond, 12 pt pour les liminaires et 14 pt pour le corps, justifié, interligne 1,5 ; titres liminaires centrés, en majuscules et en gras ; chapitres et annexes sur deux lignes (« CHAPITRE X » puis un titre de 12 mots au plus), chacun sur une nouvelle page ; chiffres romains de l'avant-propos à l'introduction générale incluse, puis arabes ; avant-propos et remerciements d'une page chacun ; résumé et abstract de 250 mots au plus ; légendes « Tableau n : Titre » au-dessus et « Figure n : Titre » en dessous, numéro en gras et titre en italique ; équations numérotées (n) à droite ; citations [n] dans l'ordre d'apparition. Introduction et conclusion générales de 25 à 40 lignes ; introduction et conclusion de chapitre de 5 à 10 lignes.",
      'EB Garamond, 12 pt front matter and 14 pt body, justified, 1.5 line spacing; front matter titles centred, in capitals and bold; chapters and appendices on two lines ("CHAPTER X" then a title of 12 words at most), each on a new page; Roman numerals from the foreword to the general introduction included, then Arabic; captions "Table n: Title" above and "Figure n: Title" below; equations numbered (n) on the right; [n] citations in order of appearance.',
    ),
  },
  {
    id: 'iam-licence',
    name: 'IAM Ouagadougou – Licence/DTS',
    description: t(
      'Times 12 pt, tableaux en chiffres romains avec titre au-dessus et source en dessous, sommaire au début, plan en trois chapitres, bibliographie alphabétique « NOM, Prénom. Titre… », annexes à pagination séparée.',
      'Times 12 pt, tables in Roman numerals with title above and source below, short contents at the start, three-chapter plan, alphabetical bibliography, separately numbered appendices.',
    ),
    appliesTo: ['memoire-licence', 'rapport-stage', 'memoire', 'rapport'],
    conformingCover: false,
    preselectConforming: false,
    fields: ['company', 'mentor', 'mentorRole'],
    settings:
      'numerotation=decimale, flottants=tableaux-romains, legende=deuxpoints, police=times, interligne=1.5, marges={margin=2.5cm}, tdm-niveaux=2',
    documentClass: 'report',
    fontSize: 12,
    bibliography: 'iam',
    bibliographyTitle: t('Bibliographie', 'Bibliography'),
    parts: [
      { kind: 'cover' },
      { kind: 'front', id: 'dedication' },
      { kind: 'front', id: 'acknowledgements' },
      { kind: 'front', id: 'acronyms' },
      { kind: 'lists' },
      { kind: 'front', id: 'foreword' },
      { kind: 'front', id: 'abstractFr' },
      { kind: 'summary' },
      { kind: 'arabic' },
      { kind: 'introduction' },
      {
        kind: 'chapter',
        title: t("Présentation de l'entreprise et de son secteur", 'The company and its sector'),
        sections: [
          { title: t("L'entreprise", 'The company'), slot: 'structure' },
          { title: t("Le secteur d'activité", 'The sector'), slot: 'contexte' },
        ],
      },
      {
        kind: 'chapter',
        title: t(
          'Généralités sur le sujet et méthodologie',
          'Overview of the subject and methodology',
        ),
        sections: [
          { title: t('Généralités', 'Overview'), slot: 'revue' },
          { title: t('Méthodologie', 'Methodology'), slot: 'methode' },
        ],
      },
      {
        kind: 'chapter',
        preview: true,
        title: t('Résultats et bilan du stage', 'Results and review of the internship'),
        sections: [
          { title: t('Missions et résultats', 'Tasks and results'), slot: 'resultats' },
          {
            title: t('Difficultés, solutions et apports', 'Difficulties, solutions and benefits'),
            slot: 'bilan',
          },
          { title: t('Suggestions', 'Suggestions'), slot: 'propositions' },
        ],
      },
      { kind: 'conclusion' },
      { kind: 'bibliography' },
      { kind: 'contents' },
      { kind: 'appendices' },
    ],
    rules: t(
      "25 à 45 pages hors annexes ; marges de 2,5 cm, Times 12 ou équivalent, interligne 1,5 ; tableaux numérotés en chiffres romains, titre au-dessus et source en dessous ; figures en chiffres arabes, titre et source en dessous ; avant-propos d'une page ; résumé de 250 mots ; sommaire au début (chapitres seulement) ; plan possible en deux parties (cadre théorique, cadre pratique) ; bibliographie alphabétique « NOM, Prénom. Titre, n° d'éd., lieu, éditeur, année, nombre de pages. » ; annexes à pagination séparée.",
      '25 to 45 pages excluding appendices; 2.5 cm margins, Times 12 or equivalent, 1.5 line spacing; tables in Roman numerals, title above and source below; figures in Arabic numerals, title and source below; alphabetical bibliography; separately numbered appendices.',
    ),
  },
  {
    id: 'isfp-master',
    name: 'ISFP – Master (gestion)',
    description: t(
      'Couverture avec maître de stage à gauche et directeur à droite, page de titre, exactement trois chapitres avec introduction et conclusion partielles, numérotation classique française, numéro de page à droite.',
      'Cover with the internship supervisor on the left and the thesis supervisor on the right, title page, exactly three chapters with partial introductions and conclusions, French classic numbering, page number on the right.',
    ),
    appliesTo: ['memoire-master', 'memoire', 'page-de-garde', 'protocole'],
    conformingCover: true,
    preselectConforming: true,
    fields: ['company', 'internshipPeriod', 'mentor', 'mentorRole', 'supervisorRole'],
    settings:
      'numerotation=francaise, flottants=continue, legende=deuxpoints, pied=droite, police=times, interligne=1.5, marges={left=3cm,right=2.5cm,top=2.5cm,bottom=2.5cm}, tdm-niveaux=2',
    documentClass: 'report',
    fontSize: 12,
    bibliography: 'authoryear',
    bibliographyTitle: t('Bibliographie', 'Bibliography'),
    parts: [
      { kind: 'cover' },
      { kind: 'titlePage' },
      { kind: 'front', id: 'dedication' },
      { kind: 'front', id: 'acknowledgements' },
      { kind: 'front', id: 'acronyms' },
      { kind: 'lists' },
      { kind: 'front', id: 'abstractFr' },
      { kind: 'front', id: 'preamble' },
      { kind: 'summary' },
      { kind: 'arabic' },
      { kind: 'introduction' },
      {
        kind: 'chapter',
        title: t('Approche théorique', 'Theoretical approach'),
        sections: framed([
          {
            title: t(
              'Questions de recherche, hypothèses et objectifs',
              'Research questions, hypotheses and objectives',
            ),
            slot: 'problematique',
          },
          {
            title: t('Concepts et revue de littérature', 'Concepts and literature review'),
            slot: 'revue',
          },
        ]),
      },
      {
        kind: 'chapter',
        title: t('Méthodologie et cadre institutionnel', 'Methodology and institutional setting'),
        sections: framed([
          { title: t('Cadre institutionnel', 'Institutional setting'), slot: 'structure' },
          { title: t('Méthodologie', 'Methodology'), slot: 'methode' },
        ]),
      },
      {
        kind: 'chapter',
        preview: true,
        title: t('Résultats et propositions', 'Results and proposals'),
        sections: framed([
          { title: t('Résultats', 'Results'), slot: 'resultats' },
          { title: t('Propositions', 'Proposals'), slot: 'propositions' },
        ]),
      },
      { kind: 'conclusion' },
      { kind: 'bibliography' },
      { kind: 'contents' },
      { kind: 'appendices' },
    ],
    rules: t(
      "Exactement trois chapitres, sans parties, chacun avec une introduction et une conclusion partielles ; conclusion générale (rappel, limites, perspectives) ; recto seul, Times 12 ou équivalent, interligne 1,5, marge gauche de 3 cm et 2,5 cm ailleurs, numéro en bas à droite ; numérotation classique française (I, A, 1, a) ; 45 à 60 pages conseillées ; résumé d'une page.",
      'Exactly three chapters, without parts, each with a partial introduction and conclusion; general conclusion; one-sided, Times 12 or equivalent, 1.5 line spacing, 3 cm left margin and 2.5 cm elsewhere, page number bottom right; French classic numbering (I, A, 1, a); 45 to 60 pages advised.',
    ),
  },
];

/**
 * The profile of an id, or the general profile (the first one) when none is chosen. An id that is
 * not a profile is an error: it never falls back to the general profile.
 */
export function templateProfile(id: TemplateProfileId | undefined): TemplateProfile {
  if (id === undefined) return TEMPLATE_PROFILES[0]!;
  const profile = TEMPLATE_PROFILES.find((item) => item.id === id);
  if (!profile) {
    throw new Error(
      `Unknown template profile "${String(id)}": expected one of ${TEMPLATE_PROFILE_IDS.join(', ')}`,
    );
  }
  return profile;
}

/** Profiles offered for a document type, the general profile first. */
export function profilesFor(category: string): TemplateProfile[] {
  return TEMPLATE_PROFILES.filter((profile) =>
    (profile.appliesTo as readonly string[]).includes(category),
  );
}

/** Style of a template, as described by its `modele.json` (one per assembled template). */
export interface TemplateStyleMeta {
  /** Package of the style (common/<style>.sty). */
  style: string;
  category: TemplateCategory;
  /** Domain of the gallery preview (none for a CV). */
  defaultDomain?: Exclude<TemplateDomain, 'aucun'>;
  /** Wizard fields the design cover uses. */
  fields: readonly TemplateField[];
  /** Layout of a CV style (family 2). */
  cv?: CvLayout;
}

/** Style of an assembled project, read back from the `% @integris-…` lines of its main.tex. */
export function readStyleMeta(main: string): TemplateStyleMeta | null {
  const line = (name: string) =>
    new RegExp(`^% @integris-${name} (.*)$`, 'm').exec(main)?.[1]?.trim();
  const style = line('style');
  const category = line('category');
  const defaultDomain = line('default-domain');
  const fields = (line('fields') ?? '').split(/\s+/).filter(Boolean) as TemplateField[];
  if (style && category === 'cv') {
    const layout = parseCvLayout(line('cv'));
    return layout ? { style, category, fields, cv: layout } : null;
  }
  if (!style || !category || !defaultDomain) return null;
  return {
    style,
    category: category as TemplateCategory,
    defaultDomain: defaultDomain as TemplateStyleMeta['defaultDomain'],
    fields,
  };
}

function parseCvLayout(text: string | undefined): CvLayout | null {
  try {
    const parsed = cvLayoutSchema.safeParse(JSON.parse(text ?? ''));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** Files of an assembled project that the generator writes (the rest is the template's style). */
export const ASSEMBLED_PATHS =
  /^(main\.tex|profil\.tex|integris-profil\.sty|couverture-conforme\.tex|references\.bib|liminaires\/|chapitres\/|annexes\/|integris-cvbase\.sty|cv-donnees\.tex|cv-exemples\.tex|publications\.bib|photo\.jpg$)/;

/**
 * Binary files of an assembled project, as [path in the project, path in the library]: the sample
 * photo of a CV.
 */
export function assembledBinaries(
  meta: TemplateStyleMeta,
  values: TemplateFieldValues,
  cvData?: CvData,
): [string, string][] {
  return meta.category === 'cv' ? cvBinaries(values, cvData) : [];
}

/** Current academic year, "2026--2027" from September. */
export function currentAcademicYear(now = new Date()): string {
  const year = now.getUTCFullYear();
  return now.getUTCMonth() >= 8 ? `${year}--${year + 1}` : `${year - 1}--${year}`;
}

const VOWEL = /^[aeiouyhAEIOUYH]/;
/** "de" before a value, elided before a vowel or a silent h: "d'informatique", "de gestion". */
export function elideDe(value: string): string {
  const plain = value.normalize('NFD').replace(/\p{M}/gu, '');
  return VOWEL.test(plain) ? `d'${value}` : `de ${value}`;
}

/** Splits a slot file: lines "%%% name" start each slot. */
export function parseSlots(text: string): Map<string, string> {
  const slots = new Map<string, string>();
  let name: string | null = null;
  let lines: string[] = [];
  const flush = () => {
    if (name) slots.set(name, lines.join('\n').trim());
  };
  for (const line of text.split('\n')) {
    const match = /^%%%\s+([a-z0-9-]+)\s*$/.exec(line);
    if (match) {
      flush();
      name = match[1]!;
      lines = [];
    } else if (name) {
      lines.push(line);
    }
  }
  flush();
  return slots;
}

export interface AssemblyInput {
  language: TemplateLanguage;
  templateName: string;
  meta: TemplateStyleMeta;
  /** Files of the template's language variant (its style package and assets). */
  styleFiles: ReadonlyMap<string, string>;
  /** Files of the common library (_commun): profiles, covers, domains, texts. */
  common: ReadonlyMap<string, string>;
  values: TemplateFieldValues;
  now?: Date;
  /** CV: what the wizard v2 collected (cv-donnees.tex). */
  cvData?: CvData;
  /** CV: template the project comes from, written in cv-donnees.tex. */
  templateId?: string;
  /** CV: a gallery preview, with no "À compléter" flags. */
  gallery?: boolean;
}

/** Field macros of every assembled project, in the order of main.tex. */
const FIELD_MACROS: readonly [TemplateField, string][] = [
  ['title', 'Titre'],
  ['subtitle', 'SousTitre'],
  ['author', 'Auteur'],
  ['country', 'Pays'],
  ['motto', 'Devise'],
  ['ministry', 'Ministere'],
  ['institution', 'Etablissement'],
  ['school', 'Ecole'],
  ['department', 'Departement'],
  ['program', 'Filiere'],
  ['option', 'Option'],
  ['laboratory', 'Laboratoire'],
  ['doctoralSchool', 'EcoleDoctorale'],
  ['company', 'Entreprise'],
  ['internshipPeriod', 'PeriodeStage'],
  ['mentor', 'MaitreStage'],
  ['mentorRole', 'FonctionMaitreStage'],
  ['supervisor', 'Encadreur'],
  ['supervisorRole', 'FonctionEncadreur'],
  ['cosupervisor', 'CoEncadreur'],
  ['president', 'President'],
  ['examiner', 'Rapporteur'],
  ['orderNumber', 'NumeroOrdre'],
  ['year', 'Annee'],
  ['date', 'LieuDate'],
];

const HEADINGS = {
  introduction: t('Introduction générale', 'General introduction'),
  conclusion: t('Conclusion générale', 'General conclusion'),
  summary: t('Sommaire', 'Contents'),
  contents: t('Table des matières', 'Table of contents'),
  appendices: t('Annexes', 'Appendices'),
};

/**
 * Bibliography of the IAM profile, with biblatex like the others: alphabetical, author-year
 * citations, entries « NOM, Prénom. Titre, n° d'éd., lieu, éditeur, année, nombre de pages. », « et al. »
 * beyond three authors, websites « [En ligne] … (page consultée le …) ».
 */
const IAM_BIBLIOGRAPHY = [
  "% Bibliographie du profil : « NOM, Prénom. Titre, n° d'éd., lieu, éditeur, année, nombre de pages. »",
  '\\usepackage[backend=bibtex, bibstyle=authortitle, citestyle=authoryear, labeldateparts=true, sorting=nyt, maxcitenames=2, maxbibnames=3, minbibnames=1, uniquename=false, dashed=false]{biblatex}',
  '\\addbibresource{references.bib}',
  '\\DeclareNameAlias{sortname}{family-given}',
  '\\DeclareNameAlias{default}{family-given}',
  '\\renewcommand*{\\mkbibnamefamily}[1]{\\MakeUppercase{#1}}',
  '\\DefineBibliographyExtras{french}{\\renewcommand*{\\mkbibnamefamily}[1]{\\MakeUppercase{#1}}}',
  '\\renewcommand*{\\revsdnamepunct}{\\addcomma\\space}',
  '\\DeclareDelimFormat[bib]{multinamedelim}{\\addsemicolon\\space}',
  '\\DeclareDelimFormat[bib]{finalnamedelim}{\\addsemicolon\\space}',
  '\\renewcommand*{\\newunitpunct}{\\addcomma\\space}',
  '\\renewcommand*{\\labelnamepunct}{\\addperiod\\space}',
  '\\renewbibmacro*{in:}{}',
  '\\DefineBibliographyStrings{french}{urlseen = {page consultée le}}',
  '\\DeclareFieldFormat{url}{\\mkbibbrackets{\\iflanguage{english}{Online}{En ligne}}\\addspace\\url{#1}}',
  '\\renewbibmacro*{publisher+location+date}{\\printlist{location}\\setunit*{\\addcomma\\space}\\printlist{publisher}\\setunit*{\\addcomma\\space}\\usebibmacro{date}\\newunit}',
  '\\renewbibmacro*{institution+location+date}{\\printlist{location}\\setunit*{\\addcomma\\space}\\printlist{institution}\\setunit*{\\addcomma\\space}\\usebibmacro{date}\\newunit}',
];

/**
 * Name of each document type and of its supervisor (conforming covers), and the title of a document
 * without samples.
 */
const DOCUMENT_LABELS: Record<string, { type: Text; supervisor: Text; title: Text }> = {
  'memoire-licence': {
    title: t('Titre du mémoire', 'Thesis title'),
    type: t('Mémoire de fin de cycle', "Bachelor's thesis"),
    supervisor: t('Directeur de mémoire', 'Thesis supervisor'),
  },
  'memoire-master': {
    title: t('Titre du mémoire', 'Thesis title'),
    type: t('Mémoire de fin de cycle', "Master's thesis"),
    supervisor: t('Directeur de mémoire', 'Thesis supervisor'),
  },
  'page-de-garde': {
    title: t('Titre du document', 'Document title'),
    type: t('Mémoire de fin de cycle', 'Thesis'),
    supervisor: t('Directeur de mémoire', 'Supervisor'),
  },
  'rapport-stage': {
    title: t('Titre du rapport de stage', 'Internship report title'),
    type: t('Rapport de stage', 'Internship report'),
    supervisor: t('Encadreur pédagogique', 'Academic supervisor'),
  },
  'rapport-projet': {
    title: t('Titre du projet', 'Project title'),
    type: t('Rapport de projet', 'Project report'),
    supervisor: t('Encadreur', 'Supervisor'),
  },
  these: {
    title: t('Titre de la thèse', 'Thesis title'),
    type: t('Thèse de doctorat', 'Doctoral thesis'),
    supervisor: t('Directeur de thèse', 'Doctoral supervisor'),
  },
  protocole: {
    title: t('Titre du mémoire envisagé', 'Title of the planned thesis'),
    type: t('Protocole de recherche', 'Research proposal'),
    supervisor: t('Directeur de mémoire', 'Thesis supervisor'),
  },
};
const DEFAULT_LABELS = DOCUMENT_LABELS['memoire-master']!;

/** Files of a project assembled from a template, a profile and a domain. */
export function assembleTemplate(input: AssemblyInput): Map<string, string> {
  const { language, meta, common, values } = input;
  if (meta.cv) {
    return assembleCv({
      language,
      templateName: input.templateName,
      style: meta.style,
      layout: meta.cv,
      fields: meta.fields,
      styleFiles: input.styleFiles,
      slots: parseSlots(common.get(`cv/${language}.tex`) ?? ''),
      common,
      values,
      data: input.cvData,
      templateId: input.templateId,
      gallery: input.gallery,
    });
  }
  const profile = templateProfile(values.profile);
  const domain: TemplateDomain = values.domain ?? meta.defaultDomain ?? 'aucun';
  const cover: TemplateCover =
    values.cover ?? (profile.preselectConforming ? 'conforme' : 'design');
  const slots = parseSlots(common.get(`domaines/${domain}/${language}.tex`) ?? '');
  const texts = parseSlots(common.get(`textes/${language}.tex`) ?? '');
  const example = domain !== 'aucun';
  const slot = (name: string, fallback = '') => slots.get(name) ?? fallback;
  const lang = (text: Text) => text[language];

  // The wizard's values, else the domain's samples; a changed title drops the samples tied to the
  // sample title (abstract, keywords) for writing guidelines.
  const given = (field: TemplateField) => {
    const value = values[field as keyof TemplateFieldValues];
    return typeof value === 'string' && cleanFieldValue(value) ? cleanFieldValue(value) : null;
  };
  const sampleTitle = slot('titre', lang((DOCUMENT_LABELS[meta.category] ?? DEFAULT_LABELS).title));
  const ownTitle = given('title') !== null && given('title') !== sampleTitle;
  const country = TEMPLATE_COUNTRIES[0];
  // No internship in a project report, a thesis or a protocol: no host organisation nor
  // internship supervisor by default.
  const withMentor = !['rapport-projet', 'these', 'protocole'].includes(meta.category);
  // A protocol is not defended: no committee by default.
  const withJury = meta.category !== 'protocole';
  const defaults: Partial<Record<TemplateField, string>> = {
    title: sampleTitle,
    subtitle: '',
    author: lang(t('Prénom NOM', 'First LAST')),
    country: country[language],
    motto: country.motto,
    ministry: slot('ministere', texts.get('ministere') ?? ''),
    institution: slot('etablissement', texts.get('etablissement') ?? ''),
    school: slot('ecole', texts.get('ecole') ?? ''),
    department: slot('departement', ''),
    program: slot('filiere', ''),
    option: slot('option', ''),
    laboratory: slot('laboratoire', ''),
    doctoralSchool: slot('ecole-doctorale', ''),
    company: withMentor ? slot('entreprise', '') : '',
    internshipPeriod: slot('periode', ''),
    mentor: withMentor ? lang(t('M. Prénom NOM', 'Mr First LAST')) : '',
    mentorRole: withMentor ? slot('fonction-maitre', '') : '',
    supervisor: lang(t('Pr Prénom NOM', 'Prof. First LAST')),
    supervisorRole: lang(t('Maître de conférences', 'Associate Professor')),
    cosupervisor: lang(t('Dr Prénom NOM', 'Dr First LAST')),
    president: withJury ? lang(t('Pr Prénom NOM', 'Prof. First LAST')) : '',
    examiner: withJury ? lang(t('Dr Prénom NOM', 'Dr First LAST')) : '',
    orderNumber: '',
    year: currentAcademicYear(input.now),
    date: '',
  };
  const asked = new Set<TemplateField>([...meta.fields, ...profile.fields]);
  const fieldLines = FIELD_MACROS.map(([field, macro]) => {
    const raw = given(field);
    const value = raw === null ? (defaults[field] ?? '') : escapeLatex(raw);
    const marker = asked.has(field) ? ` % @field ${field}` : '';
    return `\\newcommand{\\${macro}}{${value}}${marker}`;
  });
  const program = given('program') ?? defaults.program ?? '';
  fieldLines.push(
    `% « de » devant la filière, élidé devant une voyelle (à corriger ici si besoin).`,
    `\\newcommand{\\DeFiliere}{${program ? escapeLatex(language === 'fr' ? elideDe(program) : `in ${program}`) : ''}}`,
    `\\newcommand{\\AuteurCourt}{\\Auteur}`,
    `% Nom du type de document et du rôle de l'encadreur, repris par les couvertures conformes.`,
    `\\def\\IntegrisTypeDocument{${lang((DOCUMENT_LABELS[meta.category] ?? DEFAULT_LABELS).type)}}`,
    `\\def\\IntegrisLabelDirecteur{${lang((DOCUMENT_LABELS[meta.category] ?? DEFAULT_LABELS).supervisor)}}`,
  );

  const files = new Map<string, string>();
  for (const [path, content] of input.styleFiles) files.set(path, content);
  files.set('integris-profil.sty', common.get('profils/integris-profil.sty') ?? '');
  files.set(
    'profil.tex',
    [
      `% Règles du profil « ${profile.name} » (integris-profil.sty décrit chaque option).`,
      `% ${lang(TEMPLATE_PROFILE_NOTICE)}.`,
      `\\IntegrisProfil{${profile.settings}}`,
      '',
    ].join('\n'),
  );
  if (profile.conformingCover) {
    const conforming = common.get(`couvertures/${profile.id}.tex`);
    if (conforming) files.set('couverture-conforme.tex', conforming);
  }
  // A cover page alone has no text, hence no bibliography and no sample domain.
  const coverOnly = meta.category === 'page-de-garde';
  if (!coverOnly) {
    files.set(
      'references.bib',
      example ? (common.get(`domaines/${domain}/references.bib`) ?? '') : '',
    );
  }

  const body: string[] = [];
  const include = (path: string, content: string) => {
    files.set(path, `${content.trim()}\n`);
    body.push(`\\input{${path.replace(/\.tex$/, '')}}`);
  };
  const guideComment = (guide?: Text) => (guide ? `% Consigne : ${lang(guide)}\n` : '');
  // A one-line guideline becomes a comment; a longer one (LaTeX to fill in, such as an empty
  // coherence table) is written as it is.
  const guide = (name: string) => {
    const text = texts.get(name) ?? texts.get('guide-absent') ?? '';
    return text.includes('\n') ? text : `% ${text}`;
  };
  let chapterIndex = 0;
  let arabic = false;

  for (const part of partsFor(profile, meta.category)) {
    switch (part.kind) {
      case 'cover':
        // The cover is page « A »: the first page in Roman then Arabic numerals keeps its own
        // PDF destination (no « page.1 » twice).
        if (!coverOnly) body.push('\\pagenumbering{Alph}');
        body.push(
          cover === 'conforme' && profile.conformingCover
            ? '\\IntegrisCouvertureConforme'
            : '\\IntegrisCouverture',
        );
        if (!coverOnly) body.push('\\pagenumbering{roman}');
        break;
      case 'titlePage':
        body.push('% Page de titre : elle reprend la couverture.', '\\IntegrisCouvertureConforme');
        break;
      case 'front': {
        const titles: Record<FrontId, Text> = {
          dedication: t('Dédicace', 'Dedication'),
          acknowledgements: t('Remerciements', 'Acknowledgements'),
          foreword: t('Avant-propos', 'Foreword'),
          abstractFr: t('Résumé', 'Abstract'),
          abstractEn: t('Abstract', 'Résumé'),
          acronyms: t('Sigles et abréviations', 'Acronyms and abbreviations'),
          preamble: t("Préambule de l'établissement", 'Preamble of the institution'),
        };
        // A text of the document type (« foreword--these ») before the general one.
        let text = texts.get(`${part.id}--${meta.category}`) ?? texts.get(part.id) ?? '';
        if (part.id === 'abstractFr' || part.id === 'abstractEn') {
          const own = part.id === 'abstractFr' ? language : language === 'fr' ? 'en' : 'fr';
          const key = own === 'fr' ? 'resume' : 'abstract';
          const keywords = own === 'fr' ? 'mots-cles' : 'keywords';
          text =
            example && !ownTitle && slots.has(key)
              ? `${slot(key)}\n\n\\medskip\\noindent\\textbf{${own === 'fr' ? 'Mots-clés' : 'Keywords'} :} ${slot(keywords)}`
              : (texts.get(`guide-${key}`) ?? '');
        }
        if (part.id === 'acronyms') {
          text =
            example && slots.has('sigles') ? slot('sigles') : (texts.get('guide-sigles') ?? '');
        }
        include(
          `liminaires/${part.id}.tex`,
          `\\chapter*{${lang(titles[part.id])}}\n\\addcontentsline{toc}{chapter}{${lang(titles[part.id])}}\n\\markboth{${lang(titles[part.id])}}{}\n${text}`,
        );
        break;
      }
      case 'summary':
        body.push(`\\IntegrisSommaire{${lang(HEADINGS.summary)}}`);
        break;
      case 'contents':
        body.push(`\\IntegrisTableDesMatieres{${lang(HEADINGS.contents)}}`);
        break;
      case 'lists':
        body.push('\\listoffigures', '\\listoftables');
        break;
      case 'arabic':
        body.push('\\cleardoublepage', '\\pagenumbering{arabic}');
        arabic = true;
        break;
      case 'introduction': {
        const parts = ['contexte', 'problematique', 'objectifs', 'annonce'].map((name) =>
          example ? slot(name) : guide(`guide-${name}`),
        );
        include(
          'chapitres/introduction.tex',
          `\\chapter*{${lang(HEADINGS.introduction)}}\n\\addcontentsline{toc}{chapter}{${lang(HEADINGS.introduction)}}\n\\markboth{${lang(HEADINGS.introduction)}}{}\n\n${parts.join('\n\n')}`,
        );
        break;
      }
      case 'chapter': {
        chapterIndex += 1;
        const sections = part.sections.map((section) => {
          let text: string;
          if (section.slot === 'chapitre-introduction' || section.slot === 'chapitre-conclusion') {
            text = (texts.get(section.slot) ?? '').replace(
              '«CHAPITRE»',
              lang(part.title).toLowerCase(),
            );
          } else {
            text = example
              ? slot(section.slot, guide('guide-absent'))
              : guide(`guide-${section.slot}`);
          }
          const heading = section.numbered === false ? '\\section*' : '\\section';
          return `${heading}{${lang(section.title)}}\n${guideComment(section.guide)}${text}`;
        });
        include(
          `chapitres/chapitre${chapterIndex}.tex`,
          `\\chapter{${lang(part.title)}}\n${part.preview ? '\\IntegrisApercu\n' : ''}\n${sections.join('\n\n')}`,
        );
        break;
      }
      case 'conclusion':
        include(
          'chapitres/conclusion.tex',
          `\\chapter*{${lang(HEADINGS.conclusion)}}\n\\addcontentsline{toc}{chapter}{${lang(HEADINGS.conclusion)}}\n\\markboth{${lang(HEADINGS.conclusion)}}{}\n\n${example ? slot('conclusion') : guide('guide-conclusion')}`,
        );
        break;
      case 'bibliography':
        body.push(
          `\\printbibliography[heading=bibintoc, title={${lang(profile.bibliographyTitle)}}]`,
        );
        break;
      case 'appendices':
        body.push('\\IntegrisAnnexes');
        include(
          'annexes/annexes.tex',
          `\\chapter*{${lang(HEADINGS.appendices)}}\n\\addcontentsline{toc}{chapter}{${lang(HEADINGS.appendices)}}\n\\markboth{${lang(HEADINGS.appendices)}}{}\n${texts.get('annexes') ?? ''}`,
        );
        break;
    }
  }
  if (!arabic && !coverOnly) body.unshift('\\pagenumbering{arabic}');

  const bibliography = coverOnly
    ? []
    : profile.bibliography === 'iam'
      ? IAM_BIBLIOGRAPHY
      : [
          `\\usepackage[backend=bibtex, style=${profile.bibliography === 'numeric' ? 'numeric-comp, sorting=none' : 'authoryear'}, maxcitenames=2, uniquename=false]{biblatex}`,
          '\\addbibresource{references.bib}',
          ...(profile.bibliography === 'numeric'
            ? [
                // Order of appearance: the check of the citation order is made for Biber; with
                // BibTeX it asks for a new run on every compilation.
                '\\makeatletter\\csundef{blx@sortingtemplate@citeorder@relevant@none}\\makeatother',
              ]
            : []),
          ...(profile.id === 'esi-master'
            ? ['\\DefineBibliographyStrings{french}{urlseen = {visité le}}']
            : []),
        ];
  const main = [
    `% Modèle « ${input.templateName} » d'Integris LaTeX, profil « ${profile.name} ».`,
    `% ${lang(TEMPLATE_PROFILE_NOTICE)}.`,
    `% Assemblé par l'assistant de démarrage : le style est dans ${meta.style}.sty, les règles du`,
    `% profil dans profil.tex (integris-profil.sty), les textes dans liminaires/ et chapitres/.`,
    `% Consignes du profil : ${lang(profile.rules)}`,
    `% @integris-style ${meta.style}`,
    `% @integris-category ${meta.category}`,
    `% @integris-default-domain ${meta.defaultDomain}`,
    `% @integris-fields ${meta.fields.join(' ')}`,
    `\\documentclass[${profile.fontSize}pt,a4paper,oneside]{${profile.documentClass}}`,
    '',
    '% Couleurs du document : vertor (vert et or), nuit (bleu nuit), bordeaux ou noiretblanc',
    `\\newcommand{\\IntegrisPalette}{${values.palette ?? 'vertor'}} % @field palette`,
    `% Profil d'établissement, domaine des exemples et couverture choisis dans l'assistant`,
    `\\newcommand{\\IntegrisProfilChoisi}{${profile.id}} % @field profile`,
    `\\newcommand{\\IntegrisDomaine}{${domain}}${coverOnly ? '' : ' % @field domain'}`,
    `\\newcommand{\\IntegrisCouvertureChoisie}{${cover}} % @field cover`,
    '',
    `\\usepackage[${language === 'fr' ? 'french' : 'english'}]{babel}`,
    '\\usepackage{integris-profil}',
    '\\input{profil}',
    '\\IntegrisPolice',
    `\\usepackage{${meta.style}}`,
    '\\IntegrisAppliquerProfil',
    ...(files.has('couverture-conforme.tex') ? ['\\input{couverture-conforme}'] : []),
    ...bibliography,
    '',
    "% Informations de la page de garde (remplies par l'assistant ; modifiables ici)",
    ...fieldLines,
    '',
    '\\begin{document}',
    '',
    ...body,
    '',
    '\\end{document}',
    '',
  ].join('\n');
  files.set('main.tex', main);
  return files;
}
