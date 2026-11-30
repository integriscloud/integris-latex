import { describe, expect, it } from 'vitest';
import { cvLayoutSchema, cvSectionsOf } from './cv-assembly.js';
import { CV_DATA_FILE, CV_SAMPLES_FILE, readCvData, readCvSamples } from './cv-data.js';
import { assembledBinaries, assembleTemplate, readStyleMeta } from './template-assembly.js';
import { parseTemplateFields } from './templates.js';

const slots = [
  '%%% titre--standard',
  'Gestionnaire de projets',
  '%%% accroche--standard',
  'Huit ans d’expérience.',
  '%%% experience--standard',
  '\\Experience{Chef de projet}{ONG}{Ouagadougou}{2021}{\\EnCours}{',
  '  \\Mission{Pilotage du programme.}',
  '}',
  '%%% education--standard',
  '\\Formation{Master}{Université}{Ouagadougou}{2014}{2016}{}',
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
  extra: Partial<Parameters<typeof assembleTemplate>[0]> = {},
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
      ...extra,
    }),
  };
};

describe('CV assembly', () => {
  it('keeps the layout in main.tex and the data in cv-donnees.tex', () => {
    const { files } = assemble({ aside: ['skills', 'languages'] });
    const main = files.get('main.tex')!;
    const data = files.get(CV_DATA_FILE)!;
    expect(main).toContain(
      '\\usepackage{integris-cvbase}\n\\input{cv-exemples}\n\\input{cv-donnees}',
    );
    expect(main.indexOf('\\input{cv-donnees}')).toBeLessThan(
      main.indexOf('\\usepackage{integris-cv-test}'),
    );
    expect(main).toMatch(
      /\\begin\{IntegrisLaterale\}\n\\IntegrisRubrique\{skills\}\{Compétences\}\n\\IntegrisRubrique\{languages\}\{Langues\}\n\\end\{IntegrisLaterale\}\n\\begin\{IntegrisPrincipale\}\n\\IntegrisRubrique\{experience\}\{Expérience professionnelle\}/,
    );
    expect(data).toContain('\\renewcommand{\\Nom}{Prénom NOM} % @field author');
    expect(data).toContain(
      '\\renewcommand{\\TitreVise}{Gestionnaire de projets} % @field jobTitle',
    );
    expect(data).toContain('\\renewcommand{\\Photo}{photo.jpg} % @field photo');
    expect(data).toContain('\\renewcommand{\\IntegrisPalette}{vertor} % @field palette');
    expect(data).toContain(
      '\\renewcommand{\\IntegrisRubriques}{experience,education,skills,languages,interests,references} % @field sections',
    );
    expect(data).toContain('\\IntegrisDonnees{experience}{\n\\Experience{Chef de projet}');
    expect(files.get(CV_SAMPLES_FILE)).toContain(
      '\\IntegrisDefExemple{experience}{\n\\Experience{Chef de projet}',
    );
    // References on request are no sample to complete.
    expect(files.get(CV_SAMPLES_FILE)).not.toContain('{references}');
    expect(files.has('integris-cvbase.sty')).toBe(true);
    expect(files.has('integris-cv-test.sty')).toBe(true);
    expect([...files.keys()].some((path) => path.startsWith('rubriques/'))).toBe(false);
    expect(parseTemplateFields(data)).toEqual(
      expect.arrayContaining(['author', 'jobTitle', 'summary', 'palette', 'photo', 'sections']),
    );
  });

  it('reads its layout back from main.tex', () => {
    const { files, meta } = assemble({ aside: ['skills'], ats: true });
    expect(readStyleMeta(files.get('main.tex')!)).toEqual(meta);
    expect(parseTemplateFields(files.get('main.tex')!)).toContain('ats');
  });

  it('flags every kept sample, and none in a gallery preview', () => {
    const { files } = assemble({});
    const reading = readCvData(
      files.get(CV_DATA_FILE)!,
      readCvSamples(files.get(CV_SAMPLES_FILE)!),
    );
    expect(reading.status).toBe('intact');
    expect(reading.pending).toEqual([
      'author',
      'jobTitle',
      'phone',
      'email',
      'city',
      'website',
      'summary',
      'experience',
      'education',
      'skills',
      'languages',
      'interests',
    ]);
    expect(assemble({}, {}, { gallery: true }).files.get('main.tex')).toContain(
      '\\newcommand{\\IntegrisApercuGalerie}{}',
    );
    expect(files.get('main.tex')).not.toContain('IntegrisApercuGalerie');
  });

  it('hides the unchecked sections and drops the photo on request', () => {
    const { files, meta } = assemble(
      { aside: ['skills'] },
      { photo: false, sections: ['references', 'experience'] },
    );
    const data = files.get(CV_DATA_FILE)!;
    expect(data).toContain('\\renewcommand{\\Photo}{} % @field photo');
    expect(data).toContain(
      '\\renewcommand{\\IntegrisRubriques}{experience,references} % @field sections',
    );
    // Every section stays in main.tex: checking it again in the form shows it back.
    expect(files.get('main.tex')).toContain('\\IntegrisRubrique{skills}');
    expect(assembledBinaries(meta, { photo: false })).toEqual([]);
    expect(assembledBinaries(meta, {})).toEqual([['photo.jpg', 'cv/photo.jpg']]);
  });

  it('gives the sample to the fictitious person of the style, feminine job titles included', () => {
    const female = new Map(common);
    female.set(
      'cv/fr.tex',
      `${slots}\n%%% experience--standard--f\n\\Experience{Cheffe de projet}{ONG}{Ouagadougou}{2021}{\\EnCours}{}`,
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
    const data = files.get(CV_DATA_FILE)!;
    expect(data).toContain('\\renewcommand{\\Nom}{Aïcha TIENDRÉBÉOGO} % @field author');
    expect(data).toContain('\\renewcommand{\\Courriel}{a.tiendrebeogo@exemple.com} % @field email');
    expect(data).toContain(
      '\\renewcommand{\\SiteWeb}{linkedin.com/in/atiendrebeogo} % @field website',
    );
    expect(data).toContain('{Cheffe de projet}');
    expect(readStyleMeta(files.get('main.tex')!)?.cv?.person).toEqual({
      name: 'Aïcha TIENDRÉBÉOGO',
      gender: 'f',
    });
  });

  it('takes the summary typed in the wizard, up to 600 characters', () => {
    const { files } = assemble({}, { summary: 'Juriste & médiatrice. '.repeat(40) });
    const line = files
      .get(CV_DATA_FILE)!
      .split('\n')
      .find((item) => item.includes('{\\Accroche}'))!;
    expect(line).toContain('Juriste \\& médiatrice.');
    expect(line).not.toContain('Huit ans');
    const value = /\{\\Accroche\}\{(.*)\} % @field summary$/.exec(line)![1]!;
    expect(Array.from(value.replaceAll('\\&', '&'))).toHaveLength(600);
  });

  it('escapes the details typed in the wizard', () => {
    const { files } = assemble({}, { author: 'Awa & Co', email: 'a_b@exemple.com' });
    const data = files.get(CV_DATA_FILE)!;
    expect(data).toContain('\\renewcommand{\\Nom}{Awa \\& Co} % @field author');
    expect(data).toContain('\\renewcommand{\\Courriel}{a\\_b@exemple.com} % @field email');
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
    expect(main).toContain('\\IntegrisRubrique{publications}{Publications}');
    expect(files.get('publications.bib')).toContain('author={SAWADOGO, Issa}');
  });
});
