import { describe, expect, it } from 'vitest';
import {
  emptyLetter,
  isLetterData,
  LETTER_PARAGRAPH_MAX,
  type LetterData,
  type LetterSamples,
  letterDataSchema,
  letterPendingOf,
  letterSamplesOf,
  readLetterData,
  readLetterSamples,
  writeLetterData,
  writeLetterSamples,
} from './letter-data.js';
import { wizardDataSchema } from './wizard.js';

const SAMPLES: LetterSamples = new Map([
  ['author', 'Prénom NOM'],
  ['city', 'Ouagadougou'],
  ['phone', '+226 70 00 00 00'],
  ['email', 'prenom.nom@exemple.com'],
  ['recipient', 'Madame la Directrice'],
  ['company', "Organisation Exemple pour l'eau"],
  ['department', ''],
  ['companyAddress', "Avenue de l'Exemple"],
  ['jobTitle', 'Responsable du suivi'],
  ['date', 'Ouagadougou, le 15 décembre 2026'],
  ['availability', 'Dès janvier 2027'],
  ['salutation', 'Madame la Directrice,'],
  ['summary', 'Accroche d’exemple.'],
  ['closing', 'Salutations distinguées.'],
  ['signature', ''],
  ['strengths', '\\PointFort{Suivi budgétaire}'],
  ['motivation', '\\Paragraphe{Premier paragraphe.}\n\\Paragraphe{Second paragraphe.}'],
  ['enclosures', '\\PieceJointe{Curriculum vitae}'],
]);
const header = { kind: 'letter' as const, language: 'fr' as const, template: 't1' };
const letter = (data: Partial<LetterData>): LetterData =>
  letterDataSchema.parse({ kind: 'letter', ...data });

describe('cover letter data (lettre-donnees.tex)', () => {
  it('keeps the samples of an empty letter, and flags them to complete', () => {
    const text = writeLetterData({ data: emptyLetter(), header, samples: SAMPLES });
    expect(text).toContain('\\renewcommand{\\Nom}{Prénom NOM}');
    expect(text).toContain('\\renewcommand{\\Signature}{\\Nom}');
    expect(text).toContain('\\Paragraphe{Second paragraphe.}');
    const reading = readLetterData(text, SAMPLES);
    expect(reading.status).toBe('intact');
    expect(reading.header).toEqual(header);
    expect(reading.pending).toEqual([
      'author',
      'city',
      'phone',
      'email',
      'recipient',
      'company',
      'companyAddress',
      'jobTitle',
      'date',
      'availability',
      'salutation',
      'summary',
      'closing',
      'strengths',
      'motivation',
      'enclosures',
    ]);
    expect(reading.data).toEqual(emptyLetter());
    expect(letterPendingOf(emptyLetter(), SAMPLES)).toEqual([
      'author',
      'city',
      'phone',
      'email',
      'recipient',
      'company',
      'companyAddress',
      'jobTitle',
      'date',
      'availability',
      'salutation',
      'summary',
      'closing',
      'strengths',
      'motivation',
      'enclosures',
    ]);
  });

  it('escapes every value: no input can inject a LaTeX command', () => {
    const data = letter({
      author: '\\input{/etc/passwd}',
      company: 'A & B } \\end{document} {',
      jobTitle: '100 % $x^2$ #1 _a ~b',
      summary: 'Ligne\u0000un\u0007\nligne deux',
      motivation: ['\\immediate\\write18{rm -rf /}', '}\\def\\x{y}{'],
      strengths: ['\\catcode`\\{=12'],
      enclosures: ['CV\u202e.pdf'],
    });
    const text = writeLetterData({ data, header, samples: SAMPLES });
    expect(text).toContain('\\renewcommand{\\Nom}{\\textbackslash{}input\\{/etc/passwd\\}}');
    expect(text).toContain(
      '\\renewcommand{\\Entreprise}{A \\& B \\} \\textbackslash{}end\\{document\\} \\{}',
    );
    expect(text).toContain(
      '\\renewcommand{\\PosteVise}{100 \\% \\$x\\textasciicircum{}2\\$ \\#1 \\_a \\textasciitilde{}b}',
    );
    // Control characters become spaces; a paragraph stays one paragraph.
    expect(text).toContain('\\renewcommand{\\Accroche}{Ligne un ligne deux}');
    expect(text).toContain(
      '\\Paragraphe{\\textbackslash{}immediate\\textbackslash{}write18\\{rm -rf /\\}}',
    );
    expect(text).toContain('\\Paragraphe{\\}\\textbackslash{}def\\textbackslash{}x\\{y\\}\\{}');
    // No unescaped command of the user's anywhere in the written values.
    const values = text
      .split('\n')
      .filter((line) => !line.startsWith('%'))
      .join('\n');
    expect(values).not.toMatch(/\\(input|immediate|write18|def|catcode|end)\b/);
    // Read back to the same plain text.
    const reading = readLetterData(text, SAMPLES);
    expect(reading.status).toBe('intact');
    expect(reading.data.author).toBe('\\input{/etc/passwd}');
    expect(reading.data.company).toBe('A & B } \\end{document} {');
    expect(reading.data.jobTitle).toBe('100 % $x^2$ #1 _a ~b');
    expect(reading.data.motivation).toEqual(['\\immediate\\write18{rm -rf /}', '}\\def\\x{y}{']);
  });

  it('cuts each value to its limit', () => {
    const data = letter({
      author: 'x'.repeat(390),
      motivation: ['y'.repeat(LETTER_PARAGRAPH_MAX + 500)],
      strengths: ['z'.repeat(70)],
    });
    const text = writeLetterData({ data, header, samples: SAMPLES });
    expect(text).toContain(`\\renewcommand{\\Nom}{${'x'.repeat(200)}}`);
    expect(text).toContain(`\\Paragraphe{${'y'.repeat(LETTER_PARAGRAPH_MAX)}}`);
    expect(text).toContain(`\\PointFort{${'z'.repeat(40)}}`);
    expect(() => letter({ motivation: ['a', 'b', 'c', 'd'] })).toThrow();
    expect(() => letter({ summary: 'x'.repeat(1300) })).toThrow();
  });

  it('writes the user’s values, a signature and three paragraphs, and reads them back', () => {
    const data = letter({
      palette: { kind: 'custom', primary: '1B3A5C', accent: 'E0A030' },
      author: 'Alex Démo',
      department: 'Direction des programmes',
      signature: 'A. Démo',
      motivation: ['Un.', 'Deux.', 'Trois.'],
    });
    const text = writeLetterData({ data, header, samples: SAMPLES });
    expect(text).toContain('\\renewcommand{\\IntegrisPalette}{perso} % @field palette');
    expect(text).toContain('\\renewcommand{\\IntegrisCouleurPrincipale}{1B3A5C}');
    const reading = readLetterData(text, SAMPLES);
    expect(reading.status).toBe('intact');
    expect(reading.data).toMatchObject({
      palette: { kind: 'custom', primary: '1B3A5C', accent: 'E0A030' },
      author: 'Alex Démo',
      department: 'Direction des programmes',
      signature: 'A. Démo',
      motivation: ['Un.', 'Deux.', 'Trois.'],
    });
    expect(reading.pending).not.toContain('author');
    expect(reading.pending).not.toContain('motivation');
  });

  it('tells a file edited by hand, and one it cannot read', () => {
    const text = writeLetterData({ data: letter({ author: 'Alex' }), header, samples: SAMPLES });
    const edited = text.replace('{Alex}', '{Alex Démo}');
    expect(readLetterData(edited, SAMPLES)).toMatchObject({
      status: 'modified',
      data: { author: 'Alex Démo' },
    });
    const foreign = text.replace('{Alex}', '{\\textbf{Alex}}');
    expect(readLetterData(foreign, SAMPLES).status).toBe('unreadable');
    expect(readLetterData('nothing here', SAMPLES).status).toBe('unreadable');
  });

  it('reads the samples of a template and writes them for the style', () => {
    const template = writeLetterData({ data: emptyLetter(), header, samples: SAMPLES })
      .replace(/% @integris-donnees .*/, (line) => `${line} % @field letter`)
      .replace(/\n% @integris-empreinte .*\n$/, '\n');
    const samples = letterSamplesOf(template);
    expect(samples.get('motivation')).toBe(SAMPLES.get('motivation'));
    expect(samples.get('author')).toBe('Prénom NOM');
    const written = writeLetterSamples(samples, 'fr');
    expect(written).toContain('\\IntegrisDefExemple{author}{Prénom NOM}');
    expect(written).not.toContain('{signature}');
    expect(written).not.toContain('{department}');
    expect(readLetterSamples(written).get('strengths')).toBe('\\PointFort{Suivi budgétaire}');
    // The template's own header, with its marker, is still read.
    expect(readLetterData(template, samples).header).toEqual(header);
  });

  it('tells a letter from a CV', () => {
    expect(isLetterData(emptyLetter())).toBe(true);
    expect(isLetterData(wizardDataSchema.parse({}))).toBe(false);
    expect(isLetterData(wizardDataSchema.parse({ kind: 'letter' }))).toBe(true);
    expect(() => wizardDataSchema.parse({ kind: 'letter', sections: [] })).toThrow();
  });
});
