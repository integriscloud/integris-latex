import { readFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import {
  ALLOWED_PROJECT_EXTENSIONS,
  MAX_PROJECT_FILE_BYTES,
  parseSlots,
  TEMPLATE_CATEGORIES,
  TEMPLATE_DOMAINS,
  TEMPLATE_STYLES,
  templateGroupOf,
  CV_PALETTES,
  textOn,
} from '@integris/shared';
import { unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import {
  commonBinaries,
  commonFiles,
  describeTemplate,
  listTemplateFiles,
  PUBLIC_TEMPLATES,
  TEMPLATES_DIR,
  templateFiles,
  templateStyle,
  zipCommon,
  zipTemplate,
} from './templates.js';

describe('public templates', () => {
  it('ships each template once, with a document type and a style', () => {
    const slugs = PUBLIC_TEMPLATES.map((template) => template.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    for (const template of PUBLIC_TEMPLATES) {
      expect(TEMPLATE_CATEGORIES).toContain(template.category);
      expect(TEMPLATE_STYLES).toContain(template.style);
    }
    // Family 1: five templates per document type, one per style (docs/catalogue-modeles.md).
    for (const category of [
      'memoire-licence',
      'memoire-master',
      'rapport-stage',
      'rapport-projet',
      'these',
      'page-de-garde',
      'protocole',
    ]) {
      const ofType = PUBLIC_TEMPLATES.filter((template) => template.category === category);
      expect(ofType.map((template) => template.style).sort()).toEqual([...TEMPLATE_STYLES].sort());
      // All assembled from the common library, so every profile of the type applies.
      for (const template of ofType) expect(templateStyle(template.slug)?.category).toBe(category);
    }
  });

  it('draws the CVs with the twelve palettes of the wizard', () => {
    const engine = readFileSync(join(TEMPLATES_DIR, '_commun/cv/integris-cvbase.sty'), 'utf8');
    const table = [
      ...engine.matchAll(/^\\integris@palette\{(\w+)\}\{(\w{6})\}\{(\w{6})\}\{(\w{6})\}$/gm),
    ];
    expect(table.map((row) => row.slice(1))).toEqual(
      CV_PALETTES.map((palette) => [
        palette.id,
        palette.primary,
        palette.accent,
        textOn(palette.accent) === 'white' ? 'FFFFFF' : '1A1A1A',
      ]),
    );
  });

  it('ships the 15 CVs of family 2, assembled, each with its own style package', () => {
    const cvs = PUBLIC_TEMPLATES.filter((template) => template.category === 'cv');
    expect(cvs).toHaveLength(15);
    const styles = cvs.map((template) => templateStyle(template.slug)?.style);
    expect(new Set(styles).size).toBe(15);
    for (const { slug } of cvs) {
      const meta = templateStyle(slug)!;
      expect(meta.cv).toBeDefined();
      const files = listTemplateFiles(slug);
      expect(files).toContain(`fr/${meta.style}.sty`);
      expect(files).toContain('fr/photo.jpg');
      expect(files).toContain('en/cv-donnees.tex');
      expect(files).toContain('en/cv-exemples.tex');
    }
    // Two CVs for applicant tracking systems, two academic CVs with their publications.
    expect(cvs.filter(({ slug }) => templateStyle(slug)!.cv!.ats)).toHaveLength(2);
    const academic = cvs.filter(({ slug }) => templateStyle(slug)!.cv!.sample === 'academique');
    expect(academic).toHaveLength(2);
    for (const { slug } of academic)
      expect(listTemplateFiles(slug)).toContain('en/publications.bib');
  });

  describe.each(PUBLIC_TEMPLATES)('$slug', ({ slug }) => {
    const files = listTemplateFiles(slug);

    it('has a French and an English variant, each with its main.tex and the shared files', () => {
      expect(files).toContain('fr/main.tex');
      expect(files).toContain('en/main.tex');
      const shared = files.filter((path) => path.startsWith('fr/') && !path.endsWith('.tex'));
      for (const path of shared) expect(files).toContain(path.replace(/^fr\//, 'en/'));
      expect(files.every((path) => path.startsWith('fr/') || path.startsWith('en/'))).toBe(true);
    });

    it('only contains allowed file types under the size limit', () => {
      for (const [path, data] of templateFiles(slug)) {
        expect(ALLOWED_PROJECT_EXTENSIONS).toContain(extname(path));
        expect(data.byteLength).toBeLessThanOrEqual(MAX_PROJECT_FILE_BYTES);
      }
    });

    it('belongs to a gallery tab and declares start wizard fields and its palette', () => {
      const template = PUBLIC_TEMPLATES.find((item) => item.slug === slug)!;
      expect(templateGroupOf(template.category)).not.toBeNull();
      const { languages, fields, sourceHash } = describeTemplate(slug);
      expect(languages).toEqual(['fr', 'en']);
      // A cover letter of the wizard v2 declares its marker; its fields are in lettre-donnees.tex.
      expect(fields).toEqual(
        expect.arrayContaining(
          template.category === 'lettre' ? ['letter', 'palette'] : ['author', 'palette'],
        ),
      );
      expect(sourceHash).toMatch(/^[0-9a-f]{64}$/);
    });

    it('names its preview pages in both variants', () => {
      const files = templateFiles(slug);
      const decoder = new TextDecoder();
      for (const language of ['fr', 'en']) {
        const main = decoder.decode(files.get(`${language}/main.tex`));
        if (templateStyle(slug)) {
          // Assembled: the chapter of the inside page writes its number to the .aux.
          const marked = [...files]
            .filter(([path]) => path.startsWith(`${language}/chapitres/`))
            .filter(([, data]) => decoder.decode(data).includes('\\IntegrisApercu'));
          // A cover page alone and a CV have no inside page to mark: their first pages are shown.
          const category = templateStyle(slug)!.category;
          expect(marked).toHaveLength(category === 'page-de-garde' || category === 'cv' ? 0 : 1);
        } else {
          expect(main).toMatch(/^% @preview-pages \d+( \d+)?$/m);
        }
      }
    });

    it('zips deterministically with every file', () => {
      const zip = zipTemplate(slug);
      expect(zipTemplate(slug)).toEqual(zip);
      expect(Object.keys(unzipSync(zip)).sort()).toEqual(files);
    });
  });

  describe('common library of assembled templates', () => {
    const common = commonFiles();

    it('has the engine, the conforming covers, the IAM style and every domain in both languages', () => {
      for (const path of [
        'profils/integris-profil.sty',
        'couvertures/burkina.tex',
        'couvertures/esi-master.tex',
        'couvertures/isfp-master.tex',
        'textes/fr.tex',
        'textes/en.tex',
      ]) {
        expect(common.has(path)).toBe(true);
      }
      for (const domain of TEMPLATE_DOMAINS.filter((item) => item !== 'aucun')) {
        for (const file of ['fr.tex', 'en.tex', 'references.bib']) {
          expect(common.has(`domaines/${domain}/${file}`)).toBe(true);
        }
      }
    });

    it('gives every domain the same slots in both languages', () => {
      for (const domain of TEMPLATE_DOMAINS.filter((item) => item !== 'aucun')) {
        const fr = parseSlots(common.get(`domaines/${domain}/fr.tex`)!);
        const en = parseSlots(common.get(`domaines/${domain}/en.tex`)!);
        expect([...en.keys()]).toEqual([...fr.keys()]);
        expect(fr.get('titre')).toBeTruthy();
      }
    });

    it('cites only references of the domain, and all of them', () => {
      for (const domain of TEMPLATE_DOMAINS.filter((item) => item !== 'aucun')) {
        const keys = [
          ...common.get(`domaines/${domain}/references.bib`)!.matchAll(/^@\w+\{([^,]+),/gm),
        ].map((match) => match[1]);
        for (const language of ['fr', 'en']) {
          const text = common.get(`domaines/${domain}/${language}.tex`)!;
          const cited = new Set(
            [...text.matchAll(/\\(?:paren|text)cite\{([^}]+)\}/g)].flatMap((match) =>
              match[1]!.split(',').map((key) => key.trim()),
            ),
          );
          expect([...cited].sort()).toEqual([...keys].sort());
        }
      }
    });

    it('zips deterministically', () => {
      expect(zipCommon()).toEqual(zipCommon());
      expect(Object.keys(unzipSync(zipCommon())).sort()).toEqual(
        [...common.keys(), ...commonBinaries().keys()].sort(),
      );
    });
  });
});
