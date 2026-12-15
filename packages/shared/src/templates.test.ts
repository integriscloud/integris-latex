import { describe, expect, it } from 'vitest';
import {
  cleanFieldValue,
  escapeLatex,
  fillTemplateFields,
  galleryTabs,
  galleryTypes,
  isLongTemplateField,
  isTemplateCategory,
  parseTemplateFields,
  TEMPLATE_COUNTRIES,
  TEMPLATE_FIELD_MAX,
  templateFieldMax,
  templateFieldValuesSchema,
  templateGroupOf,
  templatePreviewKey,
  templatePreviewPages,
  templatePreviewProblem,
  templatePreviewState,
  templateVariantLanguages,
  templateVariantPrefix,
} from './templates.js';

const SOURCE = [
  '\\documentclass{report}',
  '\\newcommand{\\Titre}{Titre du mémoire} % @field title',
  '\\newcommand{\\Auteur}{Prénom Nom}   %@field   author',
  '\\newcommand{\\Inconnu}{x} % @field favouriteColour',
  '\\newcommand{\\Annee}{20XX--20XX} % @field year\r',
  '% \\newcommand{\\Faux}{y} sans marqueur',
  '\\begin{document}\\Titre\\end{document}',
].join('\n');

describe('template fields', () => {
  it('finds the known markers, in the order of the form', () => {
    expect(parseTemplateFields(SOURCE)).toEqual(['title', 'author', 'year']);
  });

  it('puts escaped values in the marked lines only', () => {
    const filled = fillTemplateFields(SOURCE, {
      title: 'Étude à 100 % des $ & # _ ^ ~ \\input{/etc/passwd}',
      author: '  Awa   Ouédraogo ',
    });
    const lines = filled.split('\n');
    expect(lines[1]).toBe(
      '\\newcommand{\\Titre}{Étude à 100 \\% des \\$ \\& \\# \\_ \\textasciicircum{} ' +
        '\\textasciitilde{} \\textbackslash{}input\\{/etc/passwd\\}} % @field title',
    );
    expect(lines[2]).toBe('\\newcommand{\\Auteur}{Awa Ouédraogo}   %@field   author');
    // Empty or missing values keep the sample; unknown keys and other lines never change.
    expect(lines.slice(3)).toEqual(SOURCE.split('\n').slice(3));
  });

  it('keeps the sample for a blank value', () => {
    expect(fillTemplateFields(SOURCE, { title: '   ' })).toBe(SOURCE);
  });

  it('cleans values to one line of limited length', () => {
    expect(cleanFieldValue('a\nb\u2028c\u0007d')).toBe('a b c d');
    expect(Array.from(cleanFieldValue('é'.repeat(500)))).toHaveLength(TEMPLATE_FIELD_MAX);
  });

  it('escapes every special character of LaTeX', () => {
    expect(escapeLatex('{}')).toBe('\\{\\}');
    expect(escapeLatex('plain text')).toBe('plain text');
  });

  it('accepts only the known fields from the browser', () => {
    expect(templateFieldValuesSchema.safeParse({ title: 'x' }).success).toBe(true);
    expect(templateFieldValuesSchema.safeParse({ other: 'x' }).success).toBe(false);
    // The palette is a choice: only the known palettes, then filled like any field.
    expect(templateFieldValuesSchema.safeParse({ palette: 'nuit' }).success).toBe(true);
    expect(templateFieldValuesSchema.safeParse({ palette: 'rose}\\input' }).success).toBe(false);
    const line = '\\newcommand{\\IntegrisPalette}{vertor} % @field palette';
    expect(parseTemplateFields(line)).toEqual(['palette']);
    expect(fillTemplateFields(line, { palette: 'bordeaux' })).toBe(
      '\\newcommand{\\IntegrisPalette}{bordeaux} % @field palette',
    );
  });
});

describe('fields of a cover letter', () => {
  const LETTER = [
    '\\newcommand{\\Destinataire}{Madame} % @field recipient',
    '\\newcommand{\\Motivations}{Texte} % @field motivation',
    '\\newcommand{\\Politesse}{Salutations} % @field closing',
  ].join('\n');

  it('are found in the sources, as paragraphs with their own length', () => {
    expect(parseTemplateFields(LETTER)).toEqual(['recipient', 'motivation', 'closing']);
    expect(isLongTemplateField('motivation')).toBe(true);
    expect(isLongTemplateField('recipient')).toBe(false);
    expect(templateFieldMax('motivation')).toBe(1000);
    expect(templateFieldMax('closing')).toBe(300);
    expect(templateFieldMax('recipient')).toBe(TEMPLATE_FIELD_MAX);
  });

  it('keep a paragraph on one line, escaped, cut at its length', () => {
    const filled = fillTemplateFields(LETTER, {
      motivation: `Deux stages\n\nà 100 % & plus ${'x'.repeat(1200)}`,
      closing: 'Bien à vous,',
    });
    const motivation = filled.split('\n')[1]!;
    expect(
      motivation.startsWith('\\newcommand{\\Motivations}{Deux stages à 100 \\% \\& plus x'),
    ).toBe(true);
    expect(motivation.endsWith('} % @field motivation')).toBe(true);
    expect(filled).toContain('{Bien à vous,} % @field closing');
  });
});

describe('template variants', () => {
  it('reads two variants from fr/ and en/ folders only', () => {
    expect(templateVariantLanguages(['fr/main.tex', 'en/main.tex', 'en/a/b.tex'])).toEqual([
      'fr',
      'en',
    ]);
    expect(templateVariantLanguages(['fr/main.tex', 'main.tex'])).toBeNull();
    expect(templateVariantLanguages(['fr/main.tex'])).toBeNull();
    expect(templateVariantLanguages([])).toBeNull();
  });

  it('gives the folder of a variant', () => {
    expect(templateVariantPrefix(['fr', 'en'], 'en')).toBe('en/');
    expect(templateVariantPrefix(['fr'], 'fr')).toBe('');
  });
});

describe('gallery', () => {
  it('maps categories to tabs', () => {
    expect(templateGroupOf('memoire')).toBe('studies');
    expect(templateGroupOf('cv')).toBe('personal');
    expect(templateGroupOf('official')).toBeNull();
    expect(templateGroupOf('toString')).toBeNull();
    expect(isTemplateCategory('toString')).toBe(false);
  });

  it('tells the state of the previews', () => {
    expect(templatePreviewState({ sourceHash: null, previewHash: null, previewError: null })).toBe(
      'pending',
    );
    expect(templatePreviewState({ sourceHash: 'b', previewHash: 'a', previewError: null })).toBe(
      'pending',
    );
    expect(templatePreviewState({ sourceHash: 'a', previewHash: 'a', previewError: null })).toBe(
      'ready',
    );
    expect(
      templatePreviewState({ sourceHash: 'a', previewHash: 'a', previewError: 'no_pdf' }),
    ).toBe('failed');
  });

  it('keys previews under their prefix', () => {
    expect(templatePreviewKey('t1', 'fr', 'ab'.repeat(32))).toBe(
      'template-previews/t1/fr-abababababababab.jpg',
    );
  });

  it('reads the stored failure of a preview, whatever older versions stored', () => {
    const detail = {
      language: null,
      mainFile: null,
      files: ['cachet.png'],
      fileCount: 1,
      archiveError: null,
      issues: [],
    };
    expect(templatePreviewProblem({ previewError: null, previewDetail: null })).toBeNull();
    expect(templatePreviewProblem({ previewError: 'no_main_file', previewDetail: detail })).toEqual(
      { error: 'no_main_file', detail },
    );
    // Before the details: the code alone.
    expect(templatePreviewProblem({ previewError: 'timeout', previewDetail: null })).toEqual({
      error: 'timeout',
      detail: null,
    });
    expect(templatePreviewProblem({ previewError: 'gone', previewDetail: { x: 1 } })).toEqual({
      error: 'internal',
      detail: null,
    });
  });

  it('reads the pages a template shows in the gallery', () => {
    expect(templatePreviewPages('\\documentclass{report}')).toEqual([1, 2]);
    expect(templatePreviewPages('% @preview-pages 1 7\n\\documentclass{report}')).toEqual([1, 7]);
    expect(templatePreviewPages('% @preview-pages 3')).toEqual([3]);
    expect(templatePreviewPages('% @preview-pages 0 100')).toEqual([1, 2]);
    expect(templatePreviewPages('x % @preview-pages 1 7')).toEqual([1, 2]);
  });

  it('reads camel-case fields and offers seven countries with their mottos', () => {
    const text = [
      '\\newcommand{\\Ecole}{ED Sciences et techniques} % @field doctoralSchool',
      '\\newcommand{\\Pays}{BURKINA FASO} % @field country',
      '\\newcommand{\\Devise}{La Patrie ou la Mort, nous Vaincrons} % @field motto',
    ].join('\n');
    expect(parseTemplateFields(text)).toEqual(['doctoralSchool', 'country', 'motto']);
    expect(TEMPLATE_COUNTRIES.map((country) => country.code)).toEqual([
      'BF',
      'CI',
      'ML',
      'NE',
      'TG',
      'BJ',
      'SN',
    ]);
    expect(TEMPLATE_COUNTRIES.every((country) => country.motto.length > 0)).toBe(true);
  });
});

// No empty category in the gallery (docs/spec.md, "Galerie de modèles"): a tab, a type of the
// filter or a family appears with its first template only.
describe('gallery tabs and types', () => {
  const template = (
    category: string,
    scope: 'PUBLIC' | 'ORGANIZATION' = 'PUBLIC',
  ): { category: string; group: ReturnType<typeof templateGroupOf>; scope: typeof scope } => ({
    category,
    group: scope === 'PUBLIC' ? templateGroupOf(category) : null,
    scope,
  });

  it('shows "all" only when there is no template', () => {
    expect(galleryTabs([])).toEqual(['all']);
    expect(galleryTypes([])).toEqual([]);
  });

  it('shows the groups and types that hold a template, in their order', () => {
    const templates = [template('cv'), template('memoire-master'), template('article')];
    expect(galleryTabs(templates)).toEqual(['all', 'studies', 'research', 'personal']);
    expect(galleryTypes(templates)).toEqual(['memoire-master', 'article', 'cv']);
  });

  it('shows the official tab with an official template, never its type', () => {
    const templates = [template('official', 'ORGANIZATION'), template('livre')];
    expect(galleryTabs(templates)).toEqual(['all', 'personal', 'official']);
    expect(galleryTypes(templates)).toEqual(['livre']);
  });

  it('keeps "other" templates under "all" only', () => {
    expect(galleryTabs([template('autre')])).toEqual(['all']);
    expect(galleryTypes([template('autre')])).toEqual(['autre']);
  });
});
