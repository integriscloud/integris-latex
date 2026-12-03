import { describe, expect, it } from 'vitest';
import {
  assembleTemplate,
  type AssemblyInput,
  currentAcademicYear,
  elideDe,
  parseSlots,
  profilesFor,
  readStyleMeta,
  TEMPLATE_PROFILES,
  templateProfile,
} from './template-assembly.js';
import { parseTemplateFields, TEMPLATE_PROFILE_IDS, type TemplateProfileId } from './templates.js';

const DOMAIN = `%%% titre
Titre d'exemple du domaine
%%% filiere
Informatique
%%% resume
Résumé de l'exemple \\parencite{cle}.
%%% mots-cles
un, deux
%%% abstract
Sample abstract.
%%% keywords
one, two
%%% sigles
SIG & Sigle \\\\
%%% contexte
Contexte de l'exemple.
%%% resultats
Résultats de l'exemple.
`;

const TEXTS = `%%% dedication
À mes parents.
%%% guide-resume
Rédigez ici le résumé.
%%% guide-abstract
Write the abstract here.
%%% guide-contexte
Contexte : présentez le domaine.
%%% guide-absent
Rédigez ici cette section.
%%% guide-coherence
% Une ligne par question.
\\begin{coherence}
\\end{coherence}
%%% chapitre-introduction
Ce chapitre traite de «CHAPITRE».
%%% chapitre-conclusion
Fin de «CHAPITRE».
`;

const common = new Map([
  ['profils/integris-profil.sty', '% moteur'],
  ['couvertures/burkina.tex', '\\newcommand{\\IntegrisCouvertureConforme}{}'],
  ['couvertures/esi-master.tex', '\\newcommand{\\IntegrisCouvertureConforme}{}'],
  ['couvertures/isfp-master.tex', '\\newcommand{\\IntegrisCouvertureConforme}{}'],
  ['textes/fr.tex', TEXTS],
  ['textes/en.tex', TEXTS],
  ['domaines/informatique/fr.tex', DOMAIN],
  ['domaines/informatique/en.tex', DOMAIN],
  ['domaines/informatique/references.bib', '@book{cle, title={Livre}}'],
]);

function assemble(
  values: AssemblyInput['values'] = {},
  language: 'fr' | 'en' = 'fr',
  category: AssemblyInput['meta']['category'] = 'memoire-master',
) {
  return assembleTemplate({
    language,
    templateName: 'Prisme',
    meta: {
      style: 'integris-prisme',
      category,
      defaultDomain: 'informatique',
      fields: ['title', 'subtitle', 'author', 'palette'],
    },
    styleFiles: new Map([['integris-prisme.sty', '% style']]),
    common,
    values,
    now: new Date('2026-11-23T10:00:00Z'),
  });
}

const macro = (main: string, name: string) =>
  new RegExp(`^\\\\newcommand\\{\\\\${name}\\}\\{(.*)\\}`, 'm').exec(main)?.[1];

describe('template profiles', () => {
  it('defines the five profiles with their real names, the general profile first', () => {
    expect(TEMPLATE_PROFILES.map((profile) => profile.id)).toEqual([...TEMPLATE_PROFILE_IDS]);
    expect(TEMPLATE_PROFILES.map((profile) => profile.name)).toEqual([
      'Norme générale Burkina',
      'Université Nazi BONI – ESI – Master',
      'Université Nazi BONI – ESI – Licence (guide officiel)',
      'IAM Ouagadougou – Licence/DTS',
      'ISFP – Master (gestion)',
    ]);
    expect(templateProfile(undefined).id).toBe('burkina');
  });

  it('refuses an unknown profile instead of falling back to the general one', () => {
    expect(templateProfile('esi-master').id).toBe('esi-master');
    expect(() => templateProfile('general' as TemplateProfileId)).toThrow(
      'Unknown template profile "general"',
    );
    expect(() => assemble({ profile: 'esi' as TemplateProfileId })).toThrow(
      'Unknown template profile "esi"',
    );
  });

  it('offers the profiles of a document type', () => {
    expect(profilesFor('memoire-master').map((profile) => profile.id)).toEqual([
      'burkina',
      'esi-master',
      'isfp-master',
    ]);
    expect(profilesFor('memoire-licence').map((profile) => profile.id)).toEqual([
      'burkina',
      'esi-licence',
      'iam-licence',
    ]);
    expect(profilesFor('cv')).toEqual([]);
  });

  it('preselects the conforming cover only for the profiles that describe one', () => {
    const preselected = TEMPLATE_PROFILES.filter((profile) => profile.preselectConforming);
    expect(preselected.map((profile) => profile.id)).toEqual(['esi-master', 'isfp-master']);
    for (const profile of preselected) expect(profile.conformingCover).toBe(true);
  });

  it('marks one chapter of each profile as the preview page', () => {
    for (const profile of TEMPLATE_PROFILES) {
      const previews = profile.parts.filter((part) => part.kind === 'chapter' && part.preview);
      expect(previews).toHaveLength(1);
    }
  });
});

describe('assembleTemplate', () => {
  it('assembles the general profile with the template cover and the default domain', () => {
    const files = assemble();
    const main = files.get('main.tex')!;
    expect(main).toContain('\\usepackage{integris-prisme}');
    expect(main).toContain('\\IntegrisCouverture\n');
    expect(main).not.toContain('\\IntegrisCouvertureConforme');
    expect(macro(main, 'Titre')).toBe("Titre d'exemple du domaine");
    expect(macro(main, 'SousTitre')).toBe('');
    expect(macro(main, 'Annee')).toBe('2026--2027');
    expect(macro(main, 'Filiere')).toBe('Informatique');
    expect(macro(main, 'DeFiliere')).toBe("d'Informatique");
    // Neutral committee: placeholders, never names.
    expect(macro(main, 'President')).toBe('Pr Prénom NOM');
    expect(files.get('references.bib')).toContain('@book{cle');
    expect(files.get('integris-prisme.sty')).toBe('% style');
    expect(files.has('couverture-conforme.tex')).toBe(true);
  });

  it('writes the wizard markers of the fields the template and the profile ask', () => {
    const main = assemble().get('main.tex')!;
    const fields = parseTemplateFields(main);
    expect(fields).toEqual(expect.arrayContaining(['title', 'author', 'palette', 'profile']));
    // Burkina asks the ministry and the motto, not the committee.
    expect(fields).toEqual(expect.arrayContaining(['ministry', 'motto']));
    expect(fields).not.toContain('president');
    expect(readStyleMeta(main)).toEqual({
      style: 'integris-prisme',
      category: 'memoire-master',
      defaultDomain: 'informatique',
      fields: ['title', 'subtitle', 'author', 'palette'],
    });
  });

  it('puts the wizard values in, escaped', () => {
    const main = assemble({ title: 'Réseaux & sécurité', author: 'Awa 100 %' }).get('main.tex')!;
    expect(macro(main, 'Titre')).toBe('Réseaux \\& sécurité');
    expect(macro(main, 'Auteur')).toBe('Awa 100 \\%');
  });

  it('keeps the sample abstract with the sample title, and gives guidelines for another title', () => {
    expect(assemble().get('liminaires/abstractFr.tex')).toContain("Résumé de l'exemple");
    const own = assemble({ title: 'Un tout autre sujet' });
    expect(own.get('liminaires/abstractFr.tex')).toContain('Rédigez ici le résumé.');
    expect(own.get('liminaires/abstractFr.tex')).not.toContain("Résumé de l'exemple");
    // The body keeps the samples: the student rewrites them chapter by chapter.
    expect(own.get('chapitres/introduction.tex')).toContain("Contexte de l'exemple.");
  });

  it('writes a commented empty plan for « Aucun exemple »', () => {
    const files = assemble({ domain: 'aucun' });
    expect(files.get('references.bib')).toBe('');
    expect(files.get('chapitres/introduction.tex')).toContain('% Contexte : présentez le domaine.');
    expect(files.get('chapitres/introduction.tex')).not.toContain("Contexte de l'exemple.");
    expect(macro(files.get('main.tex')!, 'Titre')).toBe('Titre du mémoire');
  });

  it('preselects the conforming cover of the ESI Master profile, and follows its plan', () => {
    const files = assemble({ profile: 'esi-master' });
    const main = files.get('main.tex')!;
    expect(main).toContain('\\IntegrisCouvertureConforme');
    expect(main).toContain('\\input{couverture-conforme}');
    expect(files.get('profil.tex')).toContain('numerotation=decimale');
    expect(main).toContain('urlseen = {visité le}');
    // Each chapter opens with an introduction and closes with a conclusion.
    const chapter = files.get('chapitres/chapitre1.tex')!;
    expect(chapter.indexOf('\\section{Introduction}')).toBeLessThan(
      chapter.indexOf('\\section{Conclusion}'),
    );
    expect(chapter).toContain('présentation du cadre du stage');
    // Contents at the end, after the bibliography.
    expect(main.indexOf('\\printbibliography')).toBeLessThan(
      main.indexOf('\\IntegrisTableDesMatieres'),
    );
  });

  it('keeps the design cover when the user chooses it with a conforming profile', () => {
    const main = assemble({ profile: 'esi-master', cover: 'design' }).get('main.tex')!;
    expect(main).toMatch(/^\\IntegrisCouverture$/m);
  });

  it('formats the IAM bibliography with biblatex: alphabetical, « NOM, Prénom »', () => {
    const files = assemble({ profile: 'iam-licence' });
    const main = files.get('main.tex')!;
    expect(main).toContain('bibstyle=authortitle, citestyle=authoryear');
    expect(main).toContain('sorting=nyt');
    expect(main).toContain('\\mkbibnamefamily}[1]{\\MakeUppercase{#1}}');
    // Only file types a project accepts (docs/spec.md, "Projets").
    expect([...files.keys()].every((path) => /\.(tex|bib|sty)$/.test(path))).toBe(true);
    expect(files.has('couverture-conforme.tex')).toBe(false);
  });

  it('uses the larger class and the five-chapter plan of the ESI Licence guide', () => {
    const files = assemble({ profile: 'esi-licence' });
    expect(files.get('main.tex')).toContain('\\documentclass[14pt,a4paper,oneside]{extreport}');
    expect(files.has('chapitres/chapitre5.tex')).toBe(true);
    expect(files.get('chapitres/chapitre1.tex')).toContain('% Consigne :');
  });

  it('assembles the English variant with English headings', () => {
    const files = assemble({}, 'en');
    expect(files.get('main.tex')).toContain('\\usepackage[english]{babel}');
    expect(files.get('chapitres/introduction.tex')).toContain('General introduction');
  });
});

describe('document types', () => {
  it('gives the general profile the plan of each type', () => {
    const chapters = (category: AssemblyInput['meta']['category']) =>
      [...assemble({}, 'fr', category).keys()].filter((path) => /chapitre\d/.test(path)).length;
    expect(chapters('memoire-licence')).toBe(3);
    expect(chapters('rapport-stage')).toBe(3);
    expect(chapters('rapport-projet')).toBe(4);
    expect(chapters('these')).toBe(5);
    expect(assemble({}, 'fr', 'rapport-stage').get('chapitres/chapitre1.tex')).toContain(
      "Présentation de la structure d'accueil",
    );
    // A profile with its own plan keeps it for a report too.
    expect(
      assemble({ profile: 'esi-licence' }, 'fr', 'rapport-stage').has('chapitres/chapitre5.tex'),
    ).toBe(true);
  });

  it('builds a cover page alone, with no bibliography nor sample domain', () => {
    const files = assemble({}, 'fr', 'page-de-garde');
    const main = files.get('main.tex')!;
    expect(main).toMatch(/\\begin\{document\}\n\n\\IntegrisCouverture\n/);
    expect(main).not.toContain('biblatex');
    expect(main).not.toContain('@field domain');
    expect(files.has('references.bib')).toBe(false);
    expect([...files.keys()].some((path) => path.startsWith('chapitres/'))).toBe(false);
    // The conforming covers stay offered (decision of the 24th of November 2026).
    expect(profilesFor('page-de-garde').map((profile) => profile.id)).toEqual([
      'burkina',
      'esi-master',
      'isfp-master',
    ]);
  });

  it('follows the protocol structure with the presentation of the chosen profile', () => {
    expect(profilesFor('protocole').map((profile) => profile.id)).toEqual([
      'burkina',
      'esi-master',
      'esi-licence',
      'isfp-master',
    ]);
    const files = assemble({ profile: 'isfp-master', domain: 'aucun' }, 'fr', 'protocole');
    expect(files.get('profil.tex')).toContain('numerotation=francaise');
    expect(files.get('chapitres/chapitre1.tex')).toContain('\\section{Hypothèses}');
    const coherence = files.get('chapitres/chapitre3.tex')!;
    expect(coherence).toContain('\\IntegrisApercu');
    expect(coherence).toContain('\\section*{Questions, objectifs et hypothèses}');
    // Guidelines that are LaTeX to fill in are not commented out.
    expect(coherence).toContain('\n\\begin{coherence}');
  });
});

describe('helpers', () => {
  it('elides « de » before a vowel or a silent h', () => {
    expect(elideDe('informatique')).toBe("d'informatique");
    expect(elideDe('Économie du développement')).toBe("d'Économie du développement");
    expect(elideDe('hydrologie')).toBe("d'hydrologie");
    expect(elideDe('gestion')).toBe('de gestion');
  });

  it('gives the current academic year, starting in September', () => {
    expect(currentAcademicYear(new Date('2026-11-23T00:00:00Z'))).toBe('2026--2027');
    expect(currentAcademicYear(new Date('2027-03-01T00:00:00Z'))).toBe('2026--2027');
    expect(currentAcademicYear(new Date('2027-09-01T00:00:00Z'))).toBe('2027--2028');
  });

  it('splits slot files', () => {
    const slots = parseSlots('% en-tête\n%%% un\nA\nB\n%%% deux\n\nC\n');
    expect([...slots]).toEqual([
      ['un', 'A\nB'],
      ['deux', 'C'],
    ]);
  });
});
