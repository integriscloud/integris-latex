import {
  assembledBinaries,
  assembleTemplate,
  cvLayoutSchema,
  parseTemplateFields,
  type TemplateStyleMeta,
  TEMPLATE_FIELDS,
  type TemplateStyle,
  type TemplateField,
  type TemplateLanguage,
  templateVariantLanguages,
} from '@integris/shared';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { zipSync } from 'fflate';

// Public templates published by Integris (generic, French and English, pdfLaTeX, no university
// norms). Sources live in prisma/templates/<slug>/: one folder per language (fr/, en/) and a
// common/ folder (style, bibliography) copied into each of them; the seed zips each template and
// uploads it to MinIO.

export const TEMPLATES_DIR = fileURLToPath(new URL('../templates/', import.meta.url));

export interface PublicTemplate {
  slug: string;
  name: string;
  description: string;
  /** Document type (TEMPLATE_CATEGORIES). */
  category: string;
  style: TemplateStyle;
}

export const PUBLIC_TEMPLATES: readonly PublicTemplate[] = [
  {
    slug: 'article',
    name: 'Article scientifique',
    description:
      'Article de revue : bandeau, auteurs et affiliations, résumé et mots-clés, équations, tableau, figure et bibliographie.',
    category: 'article',
    style: 'moderne',
  },
  {
    slug: 'rapport',
    name: 'Solaire',
    description:
      'Rapport de stage à couverture pleine page en couleur, cercles superposés et frise du stage (structure, période, année).',
    category: 'rapport-stage',
    style: 'colore',
  },
  {
    slug: 'memoire',
    name: 'Toge',
    description:
      'Mémoire de Master à bandeau géométrique : chapitres numérotés, figures, tableaux, encadrés et bibliographie.',
    category: 'memoire-master',
    style: 'moderne',
  },
  {
    slug: 'master-academie',
    name: 'Académie',
    description:
      'Mémoire de Master classique : titre centré entre deux filets, fleuron, cadre fin, chapitres en chiffres romains.',
    category: 'memoire-master',
    style: 'classique',
  },
  {
    slug: 'master-prisme',
    name: 'Prisme',
    description:
      'Mémoire de Master coloré : mosaïque de triangles facettés en couverture, titres en couleur, encadrés vifs.',
    category: 'memoire-master',
    style: 'colore',
  },
  {
    slug: 'master-ligne',
    name: 'Ligne',
    description:
      'Mémoire de Master sobre : grande typographie seule, année en filigrane, mise en page aérée.',
    category: 'memoire-master',
    style: 'sobre',
  },
  {
    slug: 'master-rectorat',
    name: 'Rectorat',
    description:
      'Mémoire de Master institutionnel : en-tête officiel du pays, double cadre, deux logos et tableau du jury.',
    category: 'memoire-master',
    style: 'institutionnel',
  },
  {
    slug: 'licence-horizon',
    name: 'Horizon',
    description:
      'Mémoire de Licence au titre très gras, large bande diagonale en bas de couverture et grands numéros de chapitres détourés.',
    category: 'memoire-licence',
    style: 'moderne',
  },
  {
    slug: 'licence-parchemin',
    name: 'Parchemin',
    description:
      'Mémoire de Licence classique : composition centrée, double filet autour de la page, petites capitales et médaillon pour le logo.',
    category: 'memoire-licence',
    style: 'classique',
  },
  {
    slug: 'licence-tissage',
    name: 'Tissage',
    description:
      'Mémoire de Licence coloré : colonne de motifs tissés (losanges, chevrons) et titre en blanc sur un bloc de couleur.',
    category: 'memoire-licence',
    style: 'colore',
  },
  {
    slug: 'licence-epure',
    name: 'Épure',
    description:
      'Mémoire de Licence sobre : page presque blanche, un seul filet vertical, titre en graisse légère et informations en pied de page.',
    category: 'memoire-licence',
    style: 'sobre',
  },
  {
    slug: 'licence-faculte',
    name: 'Faculté',
    description:
      'Mémoire de Licence institutionnel : en-tête officiel en trois colonnes, cartouche encadré du titre et jury en tableau.',
    category: 'memoire-licence',
    style: 'institutionnel',
  },
  {
    slug: 'stage-atelier',
    name: 'Atelier',
    description:
      "Rapport de stage moderne : moitié gauche de la couverture en couleur avec le titre, moitié droite réservée à une photo de l'entreprise.",
    category: 'rapport-stage',
    style: 'moderne',
  },
  {
    slug: 'stage-registre',
    name: 'Registre',
    description:
      'Rapport de stage classique : couverture encadrée, titre centré et cartouche à filets fins (entreprise, école, période).',
    category: 'rapport-stage',
    style: 'classique',
  },
  {
    slug: 'stage-carnet',
    name: 'Carnet',
    description:
      'Rapport de stage sobre : fond en grille de points discrète, titre à gauche et frise des dates du stage dès la couverture.',
    category: 'rapport-stage',
    style: 'sobre',
  },
  {
    slug: 'stage-convention',
    name: 'Convention',
    description:
      "Rapport de stage institutionnel : en-tête double école et entreprise, mention « fin de cycle » et tableau d'identification du stage.",
    category: 'rapport-stage',
    style: 'institutionnel',
  },
  {
    slug: 'projet-sprint',
    name: 'Sprint',
    description:
      'Rapport de projet moderne : diagonale vive, titre géant et badges sur la couverture (équipe, durée, statut).',
    category: 'rapport-projet',
    style: 'moderne',
  },
  {
    slug: 'projet-calque',
    name: 'Calque',
    description:
      "Rapport de projet coloré : fond de couleur avec grille de plan technique et cartouche d'ingénieur (auteur, version, date).",
    category: 'rapport-projet',
    style: 'colore',
  },
  {
    slug: 'projet-cahier',
    name: 'Cahier',
    description:
      'Rapport de projet classique : bande verticale de reliure et étiquette encadrée au centre avec le titre.',
    category: 'rapport-projet',
    style: 'classique',
  },
  {
    slug: 'projet-synthese',
    name: 'Synthèse',
    description:
      'Rapport de projet sobre : titre puis résumé de quatre lignes dès la couverture, un seul filet.',
    category: 'rapport-projet',
    style: 'sobre',
  },
  {
    slug: 'projet-comite',
    name: 'Comité',
    description:
      'Rapport de projet institutionnel : logos, équipe en tableau avec les rôles, encadrant et cartouche de suivi des versions.',
    category: 'rapport-projet',
    style: 'institutionnel',
  },
  {
    slug: 'these-orbite',
    name: 'Orbite',
    description:
      'Thèse de doctorat moderne : arcs et cercles concentriques depuis un coin de la couverture, mention « Thèse de doctorat » en pastille.',
    category: 'these',
    style: 'moderne',
  },
  {
    slug: 'these-doctorale',
    name: 'Doctorale',
    description:
      'Thèse de doctorat classique : page de titre traditionnelle, école doctorale et jury complet avec les rôles.',
    category: 'these',
    style: 'classique',
  },
  {
    slug: 'these-strates',
    name: 'Strates',
    description:
      'Thèse de doctorat colorée : bandes horizontales empilées comme des couches géologiques, titre dans une bande blanche.',
    category: 'these',
    style: 'colore',
  },
  {
    slug: 'these-manuscrit',
    name: 'Manuscrit',
    description:
      'Thèse de doctorat sobre : typographie seule sur une grille stricte, grande marge à gauche et titre en italique.',
    category: 'these',
    style: 'sobre',
  },
  {
    slug: 'these-cotutelle',
    name: 'Cotutelle',
    description:
      "Thèse de doctorat institutionnelle : trois logos partenaires, cartouche de l'école doctorale, numéro d'ordre et jury en tableau.",
    category: 'these',
    style: 'institutionnel',
  },
  {
    slug: 'garde-monogramme',
    name: 'Monogramme',
    description:
      'Page de garde moderne : initiales du titre en filigrane géant et typographie très grasse.',
    category: 'page-de-garde',
    style: 'moderne',
  },
  {
    slug: 'garde-lettrine',
    name: 'Lettrine',
    description:
      'Page de garde classique : composition centrée, ornement, double filet et lettrine sur la première ligne du titre.',
    category: 'page-de-garde',
    style: 'classique',
  },
  {
    slug: 'garde-mosaique',
    name: 'Mosaïque',
    description:
      'Page de garde colorée : grille de carrés et de quarts de cercle en haut de page, façon Bauhaus.',
    category: 'page-de-garde',
    style: 'colore',
  },
  {
    slug: 'garde-silence',
    name: 'Silence',
    description:
      "Page de garde sobre : titre seul en bas à gauche, une ligne d'informations, tout le reste vide.",
    category: 'page-de-garde',
    style: 'sobre',
  },
  {
    slug: 'garde-officielle',
    name: 'Officielle',
    description:
      "Page de garde administrative : ministère à gauche, pays et devise à droite (pays au choix dans l'assistant).",
    category: 'page-de-garde',
    style: 'institutionnel',
  },
  {
    slug: 'protocole-jalon',
    name: 'Jalon',
    description:
      'Protocole de recherche moderne : frise QS → OS → H en pastilles numérotées dans la marge, parties I à IV en grands numéros.',
    category: 'protocole',
    style: 'moderne',
  },
  {
    slug: 'protocole-memorandum',
    name: 'Mémorandum',
    description:
      'Protocole de recherche classique : note académique à double filet, parties en petites capitales, tableau de cohérence à filets fins.',
    category: 'protocole',
    style: 'classique',
  },
  {
    slug: 'protocole-boussole',
    name: 'Boussole',
    description:
      'Protocole de recherche coloré : un bloc de couleur par partie et tableau de cohérence en bandes colorées par question.',
    category: 'protocole',
    style: 'colore',
  },
  {
    slug: 'protocole-esquisse',
    name: 'Esquisse',
    description:
      'Protocole de recherche sobre : typographie seule, larges marges, numérotation fine, tableau de cohérence sans fond.',
    category: 'protocole',
    style: 'sobre',
  },
  {
    slug: 'protocole-commission',
    name: 'Commission',
    description:
      'Protocole de recherche institutionnel : en-tête officiel (ministère, pays et devise) et cartouche « Visa du directeur » avec date et signature.',
    category: 'protocole',
    style: 'institutionnel',
  },
  {
    slug: 'beamer',
    name: 'Présentation de soutenance',
    description:
      'Diaporama 16:9 au thème vert et or : titre, intercalaires, graphiques, chiffres clés et blocs.',
    category: 'beamer',
    style: 'moderne',
  },
  {
    slug: 'cv',
    name: 'Sève',
    description:
      'CV d’une page à barre latérale colorée : photo ronde, coordonnées, compétences en jauges, langues en points et parcours en frise.',
    category: 'cv',
    style: 'moderne',
  },
  {
    slug: 'lettre-motivation',
    name: 'Sève — lettre',
    description:
      'Lettre de motivation assortie au CV Sève : barre latérale colorée avec coordonnées et pièces jointes, objet sur filet doré, accroche, motivations et formule de politesse.',
    category: 'lettre',
    style: 'moderne',
  },
  {
    slug: 'cv-prefecture',
    name: 'Préfecture',
    description:
      'CV sobre pour la fonction publique : une colonne, nom centré en petites capitales, filets fins, dates dans la marge, police à empattements.',
    category: 'cv',
    style: 'institutionnel',
  },
  {
    slug: 'cv-grand-livre',
    name: 'Grand Livre',
    description:
      'CV d’une page pour la banque et la finance : bandeau plein avec le nom en blanc, deux colonnes équilibrées, compétences en grille.',
    category: 'cv',
    style: 'sobre',
  },
  {
    slug: 'cv-chancellerie',
    name: 'Chancellerie',
    description:
      'CV très formel : double filet autour de la page, profil encadré de gris clair, titres soulignés, dates alignées à droite.',
    category: 'cv',
    style: 'classique',
  },
  {
    slug: 'cv-rive',
    name: 'Rive',
    description:
      'CV d’une page à barre latérale claire à droite : photo carrée, compétences notées par points, colonne principale aérée.',
    category: 'cv',
    style: 'moderne',
  },
  {
    slug: 'cv-pilier',
    name: 'Pilier',
    description:
      'CV moderne : bande étroite sur toute la hauteur avec les coordonnées en icônes, grand nom en tête, rubriques en cartes.',
    category: 'cv',
    style: 'moderne',
  },
  {
    slug: 'cv-motif',
    name: 'Motif',
    description:
      'CV créatif d’une page : bandeau à motif géométrique, photo en médaillon qui déborde, titres en couleur d’accent.',
    category: 'cv',
    style: 'colore',
  },
  {
    slug: 'cv-frise',
    name: 'Frise',
    description:
      'CV créatif d’une page : chronologie verticale au centre, expériences et formations alternées à gauche et à droite.',
    category: 'cv',
    style: 'colore',
  },
  {
    slug: 'cv-affiche',
    name: 'Affiche',
    description:
      'CV créatif d’une page : nom en très grand, blocs asymétriques, compétences et langues en cercles.',
    category: 'cv',
    style: 'colore',
  },
  {
    slug: 'cv-chaire',
    name: 'Chaire',
    description:
      'CV académique de deux pages : postes, formation, publications numérotées par catégorie, enseignements et encadrements.',
    category: 'cv',
    style: 'classique',
  },
  {
    slug: 'cv-laboratoire',
    name: 'Laboratoire',
    description:
      'CV académique de deux pages : années dans la marge, indicateurs de publication en tête, publications classées par année.',
    category: 'cv',
    style: 'sobre',
  },
  {
    slug: 'cv-envol',
    name: 'Envol',
    description:
      'CV de premier emploi : formation d’abord, encart « Objectif » sous le nom, compétences en étiquettes arrondies.',
    category: 'cv',
    style: 'moderne',
  },
  {
    slug: 'cv-tremplin',
    name: 'Tremplin',
    description:
      'CV de stage ou de jeune diplômé : stages et engagements mis en avant, bandeau de compétences, couleurs fraîches.',
    category: 'cv',
    style: 'colore',
  },
  {
    slug: 'cv-clair',
    name: 'Clair',
    description:
      'CV d’une colonne lisible par les logiciels de recrutement : ni icône ni tableau, titres usuels, texte copiable.',
    category: 'cv',
    style: 'sobre',
  },
  {
    slug: 'cv-lineaire',
    name: 'Linéaire',
    description:
      'CV compact d’une page lisible par les logiciels de recrutement : filet de couleur sous les titres, dates à droite.',
    category: 'cv',
    style: 'sobre',
  },
];

/** Folder of a template shared by its language variants. */
const COMMON = 'common/';

/** Relative POSIX paths of every file under a folder, sorted. */
function filesUnder(root: string): string[] {
  return readdirSync(root, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(root, join(entry.parentPath, entry.name)).split(sep).join('/'))
    .sort();
}

/**
 * Files of a template's ZIP: path in the archive → path in the template folder. The files of
 * `common/` are copied into each language folder (`fr/`, `en/`), or to the root of a template
 * with one language.
 */
export function templateEntries(slug: string): Map<string, string> {
  const own = filesUnder(join(TEMPLATES_DIR, slug));
  const common = own.filter((path) => path.startsWith(COMMON));
  const sources = own.filter((path) => !path.startsWith(COMMON));
  const languages = templateVariantLanguages(sources);
  const entries = new Map(sources.map((path) => [path, path]));
  for (const path of common) {
    const name = path.slice(COMMON.length);
    for (const prefix of languages ? languages.map((language) => `${language}/`) : ['']) {
      if (!entries.has(prefix + name)) entries.set(prefix + name, path);
    }
  }
  return new Map([...entries].sort(([a], [b]) => a.localeCompare(b)));
}

/** Folder of the common library of assembled templates (profiles, covers, domains, texts). */
export const COMMON_DIR = join(TEMPLATES_DIR, '_commun');

/** Images of the common library (the sample photo of the CVs), the other files being text. */
const BINARY = /\.(jpe?g|png)$/i;

/** Text files of the common library, by path relative to `_commun/`. */
export function commonFiles(): Map<string, string> {
  return new Map(
    filesUnder(COMMON_DIR)
      .filter((path) => !BINARY.test(path))
      .map((path) => [path, readFileSync(join(COMMON_DIR, path), 'utf8')]),
  );
}

/** Images of the common library, by path relative to `_commun/`. */
export function commonBinaries(): Map<string, Uint8Array> {
  return new Map(
    filesUnder(COMMON_DIR)
      .filter((path) => BINARY.test(path))
      .map((path) => [path, readFileSync(join(COMMON_DIR, path))]),
  );
}

/** Style of an assembled template (its `modele.json`), or null for a template written by hand. */
export function templateStyle(slug: string): TemplateStyleMeta | null {
  const path = join(TEMPLATES_DIR, slug, 'modele.json');
  if (!existsSync(path)) return null;
  const meta = JSON.parse(readFileSync(path, 'utf8')) as TemplateStyleMeta;
  return meta.cv ? { ...meta, cv: cvLayoutSchema.parse(meta.cv) } : meta;
}

/**
 * Files of a template's ZIP. An assembled template (docs/spec.md, point 7) is generated for each
 * language with the general profile and its preview domain, from its style package (`common/`)
 * and the common library; the others are their folder, `common/` copied into each language.
 */
export function templateFiles(slug: string, now = new Date()): Map<string, Uint8Array> {
  const root = join(TEMPLATES_DIR, slug);
  const meta = templateStyle(slug);
  const files = new Map<string, Uint8Array>();
  if (!meta) {
    for (const [path, source] of templateEntries(slug))
      files.set(path, readFileSync(join(root, source)));
    return files;
  }
  const template = PUBLIC_TEMPLATES.find((item) => item.slug === slug)!;
  const style = new Map(
    filesUnder(join(root, 'common')).map((path) => [
      path,
      readFileSync(join(root, 'common', path), 'utf8'),
    ]),
  );
  const common = commonFiles();
  const binaries = commonBinaries();
  for (const language of ['fr', 'en'] as const) {
    const assembled = assembleTemplate({
      language,
      templateName: template.name,
      meta,
      styleFiles: style,
      common,
      values: {},
      now,
      // The gallery shows the samples without their "À compléter" flags.
      gallery: true,
    });
    for (const [path, content] of assembled)
      files.set(`${language}/${path}`, encoder.encode(content));
    for (const [path, source] of assembledBinaries(meta, {})) {
      const data = binaries.get(source);
      if (data) files.set(`${language}/${path}`, data);
    }
  }
  return new Map([...files].sort(([a], [b]) => a.localeCompare(b)));
}

const encoder = new TextEncoder();

/** Paths of every file of a template's ZIP, sorted. */
export function listTemplateFiles(slug: string): string[] {
  return [...templateFiles(slug).keys()];
}

// Fixed timestamp so the same sources always produce the same ZIP bytes.
const ZIP_MTIME = new Date('2026-01-01T00:00:00Z');

/** Deterministic ZIP of files. */
function zipFiles(files: Map<string, Uint8Array>): Uint8Array {
  const entries: Record<string, [Uint8Array, { mtime: Date }]> = {};
  for (const [path, data] of files) entries[path] = [data, { mtime: ZIP_MTIME }];
  return zipSync(entries, { level: 9 });
}

/** Deterministic ZIP of a template. */
export function zipTemplate(slug: string): Uint8Array {
  return zipFiles(templateFiles(slug));
}

/** ZIP of the common library, read by the API to assemble a project from the wizard's choices. */
export function zipCommon(): Uint8Array {
  return zipFiles(
    new Map<string, Uint8Array>([
      ...[...commonFiles()].map(([path, content]) => [path, encoder.encode(content)] as const),
      ...commonBinaries(),
    ]),
  );
}

/**
 * What the gallery stores about a template folder: its languages (`fr/` and `en/` folders, else
 * French at the root), the wizard fields of its `.tex` files, and the SHA-256 of its ZIP.
 */
export function describeTemplate(slug: string): {
  zip: Uint8Array;
  languages: TemplateLanguage[];
  fields: TemplateField[];
  sourceHash: string;
} {
  const files = templateFiles(slug);
  const paths = [...files.keys()];
  const fields = new Set<TemplateField>();
  const decoder = new TextDecoder();
  for (const [path, data] of files) {
    if (!path.endsWith('.tex')) continue;
    for (const field of parseTemplateFields(decoder.decode(data))) fields.add(field);
  }
  const zip = zipFiles(files);
  return {
    zip,
    languages: templateVariantLanguages(paths) ?? ['fr'],
    fields: TEMPLATE_FIELDS.filter((field) => fields.has(field)),
    sourceHash: createHash('sha256').update(zip).digest('hex'),
  };
}
