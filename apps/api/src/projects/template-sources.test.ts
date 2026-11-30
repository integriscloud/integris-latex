import { assembleTemplate } from '@integris/shared';
import { describe, expect, it } from 'vitest';
import { assembleVariant, keepsDefaultAssembly } from './template-sources.js';
import type { ExtractedFile } from './zip-import.js';

const encoder = new TextEncoder();
const decoder = new TextDecoder();
const text = (path: string, content: string): ExtractedFile => ({
  path,
  bytes: encoder.encode(content),
  kind: 'TEXT',
});

const common = new Map([
  ['profils/integris-profil.sty', '% moteur'],
  ['couvertures/esi-master.tex', '\\newcommand{\\IntegrisCouvertureConforme}{}'],
  ['textes/fr.tex', '%%% guide-resume\nRédigez ici le résumé.\n'],
  ['domaines/sante/fr.tex', '%%% titre\nCouverture vaccinale\n%%% resume\nRésumé santé.\n'],
  ['domaines/sante/references.bib', '@book{a, title={A}}'],
  ['domaines/gestion/fr.tex', '%%% titre\nRisque de crédit\n%%% resume\nRésumé gestion.\n'],
  ['domaines/gestion/references.bib', '@book{b, title={B}}'],
]);
const library = [...common].map(([path, content]) => text(path, content));

/** The gallery's archive variant: the default assembly, plus the style and a logo. */
const variant: ExtractedFile[] = [
  ...[
    ...assembleTemplate({
      language: 'fr',
      templateName: 'Rectorat',
      meta: {
        style: 'integris-rectorat',
        category: 'memoire-master',
        defaultDomain: 'sante',
        fields: ['title', 'author'],
      },
      styleFiles: new Map([['integris-rectorat.sty', '% style']]),
      common,
      values: {},
    }),
  ].map(([path, content]) => text(path, content)),
  { path: 'logo.png', bytes: new Uint8Array([137, 80, 78, 71]), kind: 'BINARY' },
];

const file = (files: ExtractedFile[] | null, path: string) =>
  decoder.decode(files?.find((item) => item.path === path)?.bytes);

describe('assembleVariant', () => {
  it('rebuilds the project with the chosen profile and domain, keeping the style and binaries', () => {
    const files = assembleVariant(
      variant,
      library,
      { profile: 'esi-master', domain: 'gestion', title: 'Mon sujet' },
      'fr',
      'Rectorat',
    );
    expect(file(files, 'integris-rectorat.sty')).toBe('% style');
    expect(files?.find((item) => item.path === 'logo.png')?.kind).toBe('BINARY');
    expect(file(files, 'references.bib')).toContain('@book{b');
    expect(file(files, 'main.tex')).toContain('\\newcommand{\\Titre}{Mon sujet}');
    expect(file(files, 'main.tex')).toContain('\\IntegrisCouvertureConforme');
    expect(file(files, 'couverture-conforme.tex')).toContain('IntegrisCouvertureConforme');
    // Another title: the sample abstract gives way to guidelines.
    expect(file(files, 'liminaires/abstractFr.tex')).toContain('Rédigez ici le résumé.');
    // Nothing of the former assembly is left behind.
    expect(files?.filter((item) => item.path === 'main.tex')).toHaveLength(1);
  });

  it('leaves a template written by hand, or a missing library, to fillFields', () => {
    expect(
      assembleVariant([text('main.tex', '\\documentclass{article}')], library, {}, 'fr', 'X'),
    ).toBeNull();
    expect(assembleVariant(variant, [], {}, 'fr', 'Rectorat')).toBeNull();
  });
});

describe('keepsDefaultAssembly', () => {
  it('is true only for the gallery’s profile, domain and cover', () => {
    expect(keepsDefaultAssembly(variant, { title: 'Autre' })).toBe(true);
    expect(keepsDefaultAssembly(variant, { profile: 'burkina', domain: 'sante' })).toBe(true);
    expect(keepsDefaultAssembly(variant, { domain: 'gestion' })).toBe(false);
    expect(keepsDefaultAssembly(variant, { profile: 'esi-master' })).toBe(false);
    expect(keepsDefaultAssembly(variant, { cover: 'conforme' })).toBe(false);
  });
});

describe('CV projects', () => {
  const photo: ExtractedFile = {
    path: 'cv/photo.jpg',
    bytes: new Uint8Array([0xff, 0xd8, 0xff, 1]),
    kind: 'BINARY',
  };
  const cvLibrary = [
    text(
      'cv/fr.tex',
      '%%% titre--standard\nGestionnaire\n%%% experience--standard\n\\Entree{a}{b}{c}{d}\n',
    ),
    text('cv/integris-cvbase.sty', '% moteur des CV'),
    photo,
  ];
  const meta = {
    style: 'integris-cv',
    category: 'cv' as const,
    fields: [],
    cv: {
      sample: 'standard' as const,
      aside: [],
      ats: false,
      fontSize: 10 as const,
      person: { name: 'Awa SOMÉ', gender: 'f' as const },
    },
  };
  const cvVariant: ExtractedFile[] = [
    ...[
      ...assembleTemplate({
        language: 'fr',
        templateName: 'Sève',
        meta,
        styleFiles: new Map([['integris-cv.sty', '% style']]),
        common: new Map(
          cvLibrary
            .filter((item) => item.kind === 'TEXT')
            .map((item) => [item.path, decoder.decode(item.bytes)]),
        ),
        values: {},
      }),
    ].map(([path, content]) => text(path, content)),
    { path: 'photo.jpg', bytes: photo.bytes, kind: 'BINARY' },
  ];

  it('copies the sample photo from the library, or leaves it out', () => {
    const files = assembleVariant(cvVariant, cvLibrary, { author: 'Awa' }, 'fr', 'Sève');
    expect(files?.filter((item) => item.path === 'photo.jpg')).toEqual([
      { path: 'photo.jpg', bytes: photo.bytes, kind: 'BINARY' },
    ]);
    expect(file(files, 'cv-donnees.tex')).toContain('\\renewcommand{\\Nom}{Awa} % @field author');
    const without = assembleVariant(cvVariant, cvLibrary, { photo: false }, 'fr', 'Sève');
    expect(without?.some((item) => item.path === 'photo.jpg')).toBe(false);
    expect(file(without, 'cv-donnees.tex')).toContain('\\renewcommand{\\Photo}{} % @field photo');
  });

  it('keeps the gallery cache only with the photo and every section', () => {
    expect(keepsDefaultAssembly(cvVariant, { author: 'Awa' })).toBe(true);
    expect(keepsDefaultAssembly(cvVariant, { photo: false })).toBe(false);
    expect(keepsDefaultAssembly(cvVariant, { sections: ['experience'] })).toBe(false);
    expect(
      keepsDefaultAssembly(cvVariant, {
        sections: ['experience', 'education', 'skills', 'languages', 'interests', 'references'],
      }),
    ).toBe(true);
  });
});
