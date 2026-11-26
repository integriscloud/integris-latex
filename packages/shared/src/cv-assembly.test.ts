import { describe, expect, it } from 'vitest';
import { cvLayoutSchema, cvSectionsOf } from './cv-assembly.js';
import { assembledBinaries, assembleTemplate, readStyleMeta } from './template-assembly.js';
import { parseTemplateFields } from './templates.js';

const slots = [
  '%%% titre--standard',
  'Gestionnaire de projets',
  '%%% accroche--standard',
  'Huit ans d’expérience.',
  '%%% experience--standard',
  '\\Entree{2021}{Chef de projet}{ONG}{Ouagadougou}',
  '%%% education--standard',
  '\\Entree{2016}{Master}{Université}{Ouagadougou}',
  '%%% skills--standard',
  '\\Competence{Excel}{4}',
  '%%% languages--standard',
  '\\Langue{Français}{Courant}{5}',
  '%%% interests--standard',
  '\\Interet{Lecture}',
  '%%% references',
  '\\ReferencesSurDemande',
].join('\n');

const common = new Map([
  ['cv/fr.tex', slots],
  ['cv/integris-cvbase.sty', '% engine'],
  ['cv/publications.bib', '@article{a, author={NOM, Prénom}, title={A}}'],
]);

const assemble = (
  layout: Partial<ReturnType<typeof cvLayoutSchema.parse>>,
  values: Parameters<typeof assembleTemplate>[0]['values'] = {},
) => {
  const meta = {
    style: 'integris-cv-test',
    category: 'cv' as const,
    fields: [],
    cv: cvLayoutSchema.parse({ sample: 'standard', ...layout }),
  };
  return {
    meta,
    files: assembleTemplate({
      language: 'fr',
      templateName: 'Test',
      meta,
      styleFiles: new Map([['integris-cv-test.sty', '% style']]),
      common,
      values,
    }),
  };
};

describe('CV assembly', () => {
  it('writes the contact details, the photo and one file per section', () => {
    const { files } = assemble({ aside: ['skills', 'languages'] });
    const main = files.get('main.tex')!;
    expect(main).toContain('\\newcommand{\\Nom}{Prénom NOM} % @field author');
    expect(main).toContain('\\newcommand{\\TitreVise}{Gestionnaire de projets} % @field jobTitle');
    expect(main).toContain('\\newcommand{\\Photo}{photo.jpg} % @field photo');
    expect(main).toContain('\\newcommand{\\Accroche}{Huit ans d’expérience.} % @field summary');
    expect(files.get('rubriques/experience.tex')).toBe(
      '\\Rubrique[experience]{Expérience professionnelle}\n\\Entree{2021}{Chef de projet}{ONG}{Ouagadougou}\n',
    );
    expect(files.has('integris-cvbase.sty')).toBe(true);
    expect(files.has('integris-cv-test.sty')).toBe(true);
    // The side column first, then the main one, in the order of the sample.
    expect(main).toMatch(
      /\\begin\{IntegrisLaterale\}\n\\input\{rubriques\/competences\}\n\\input\{rubriques\/langues\}\n\\end\{IntegrisLaterale\}\n\\begin\{IntegrisPrincipale\}\n\\input\{rubriques\/experience\}\n\\input\{rubriques\/formation\}\n\\input\{rubriques\/interets\}/,
    );
    expect(parseTemplateFields(main)).toEqual([
      'author',
      'jobTitle',
      'summary',
      'email',
      'phone',
      'city',
      'website',
      'palette',
      'photo',
      'sections',
    ]);
  });

  it('reads its layout back from main.tex', () => {
    const { files, meta } = assemble({ aside: ['skills'], ats: true });
    expect(readStyleMeta(files.get('main.tex')!)).toEqual(meta);
    expect(parseTemplateFields(files.get('main.tex')!)).toContain('ats');
  });

  it('keeps only the chosen sections, and drops the photo on request', () => {
    const { files, meta } = assemble(
      { aside: ['skills'] },
      { photo: false, sections: ['references', 'experience'] },
    );
    const main = files.get('main.tex')!;
    expect(main).toContain('\\newcommand{\\Photo}{} % @field photo');
    expect([...files.keys()].filter((path) => path.startsWith('rubriques/')).sort()).toEqual([
      'rubriques/experience.tex',
      'rubriques/references.tex',
    ]);
    // The side column stays, empty: the style draws its contact details there.
    expect(main).toContain('\\begin{IntegrisLaterale}\n\\end{IntegrisLaterale}');
    expect(assembledBinaries(meta, { photo: false })).toEqual([]);
    expect(assembledBinaries(meta, {})).toEqual([['photo.jpg', 'cv/photo.jpg']]);
  });

  it('gives the sample to the fictitious person of the style, feminine job titles included', () => {
    const female = new Map(common);
    female.set(
      'cv/fr.tex',
      `${slots}\n%%% experience--standard--f\n\\Entree{2021}{Cheffe de projet}{ONG}{Ouagadougou}`,
    );
    const meta = {
      style: 'integris-cv-test',
      category: 'cv' as const,
      fields: [],
      cv: cvLayoutSchema.parse({
        sample: 'standard',
        person: { name: 'Aïcha TIENDRÉBÉOGO', gender: 'f' },
      }),
    };
    const files = assembleTemplate({
      language: 'fr',
      templateName: 'Test',
      meta,
      styleFiles: new Map(),
      common: female,
      values: {},
    });
    const main = files.get('main.tex')!;
    expect(main).toContain('\\newcommand{\\Nom}{Aïcha TIENDRÉBÉOGO} % @field author');
    expect(main).toContain('\\newcommand{\\Courriel}{a.tiendrebeogo@exemple.com} % @field email');
    expect(main).toContain(
      '\\newcommand{\\SiteWeb}{linkedin.com/in/atiendrebeogo} % @field website',
    );
    expect(files.get('rubriques/experience.tex')).toContain('{Cheffe de projet}');
    expect(readStyleMeta(main)?.cv?.person).toEqual({ name: 'Aïcha TIENDRÉBÉOGO', gender: 'f' });
  });

  it('takes the summary typed in the wizard, up to 600 characters', () => {
    const { files } = assemble({}, { summary: 'Juriste & médiatrice. '.repeat(40) });
    const line = files
      .get('main.tex')!
      .split('\n')
      .find((item) => item.includes('{\\Accroche}'))!;
    expect(line).toContain('Juriste \\& médiatrice.');
    expect(line).not.toContain('Huit ans');
    const value = /\{\\Accroche\}\{(.*)\} % @field summary$/.exec(line)![1]!;
    expect(Array.from(value.replaceAll('\\&', '&'))).toHaveLength(600);
  });

  it('escapes the details typed in the wizard', () => {
    const { files } = assemble({}, { author: 'Awa & Co', email: 'a_b@exemple.com' });
    const main = files.get('main.tex')!;
    expect(main).toContain('\\newcommand{\\Nom}{Awa \\& Co} % @field author');
    expect(main).toContain('\\newcommand{\\Courriel}{a\\_b@exemple.com} % @field email');
  });

  it('adds the publications of an academic CV with biblatex and BibTeX', () => {
    expect(cvSectionsOf('academique')).toContain('publications');
    expect(cvSectionsOf('standard')).not.toContain('publications');
    const { files } = assemble({
      sample: 'academique',
      person: { name: 'Issa SAWADOGO', gender: 'm' },
    });
    const main = files.get('main.tex')!;
    expect(main).toContain('backend=bibtex');
    expect(main).toContain('\\addbibresource{publications.bib} % @field publications');
    expect(files.get('rubriques/publications.tex')).toContain('\\IntegrisPublications');
    expect(files.get('publications.bib')).toContain('@article');
    // The library's owner "NOM, Prénom" becomes the CV's person.
    expect(files.get('publications.bib')).toContain('author={SAWADOGO, Issa}');
  });
});
