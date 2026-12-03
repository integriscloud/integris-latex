// Writes template projects into folders, as the platform creates them (docs/spec.md, "Lot
// Perfectionnement V1", point 7), for checking them with TeX:
//   pnpm --filter @integris/db exec tsx prisma/assemble.ts <slug> <fr|en> <out> [profile] [domain] [cover]
//     one assembled template, with the wizard's choices;
//   pnpm --filter @integris/db exec tsx prisma/assemble.ts --all <out>
//     every variant the CI compiles (scripts/check-templates.mjs): each template in each language
//     as the gallery shows it, then each profile with the witness template and its conforming cover,
//     and the commented empty plan. One folder per variant: <out>/<name>/.
// An unknown or ambiguous profile, domain or cover stops it with exit code 64. pnpm --filter …
// exec reports any failure as 1: to see 64, run it from packages/db (pnpm exec tsx prisma/assemble.ts …).
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import {
  assembledBinaries,
  assembleTemplate,
  type CvData,
  cvDataSchema,
  TEMPLATE_COVERS,
  TEMPLATE_DOMAINS,
  TEMPLATE_PROFILE_IDS,
  TEMPLATE_PROFILES,
  templateProfile,
  type TemplateCover,
  type TemplateDomain,
  type TemplateFieldValues,
  type TemplateLanguage,
  type TemplateProfileId,
} from '@integris/shared';
import {
  commonBinaries,
  commonFiles,
  PUBLIC_TEMPLATES,
  TEMPLATES_DIR,
  templateFiles,
  templateStyle,
} from './seed-data/templates.js';

/** Template every profile is checked with. */
const WITNESS = 'memoire';
/** CV checked with a reduced choice of sections, and filled in with a custom palette. */
const CV_WITNESS = 'cv';
const FILLED_CV = cvDataSchema.parse({
  palette: { kind: 'custom', primary: '5A2D82', accent: 'E8A33D' },
  author: 'Awa KABORÉ',
  jobTitle: 'Juriste d’affaires & médiatrice',
  phone: '+226 76 12 34 56',
  email: 'awa_kabore@exemple.com',
  city: 'Bobo-Dioulasso, Burkina Faso',
  website: 'https://www.exemple.com/~awa',
  summary:
    'Dix ans de conseil aux PME ; 100 % des dossiers suivis jusqu’au jugement. Je recherche un poste de responsable juridique.',
  experience: [
    {
      title: 'Juriste principale',
      organisation: 'Cabinet de conseil {Kaboré}',
      place: 'Bobo-Dioulasso',
      start: '2019',
      current: true,
      details: ['Rédaction des contrats', 'Contentieux commercial', 'Formation des équipes #1'],
    },
    {
      title: 'Stagiaire',
      organisation: 'Tribunal de commerce',
      place: 'Ouagadougou',
      start: '2018',
      end: '2019',
    },
  ],
  education: [
    {
      title: 'Master en droit des affaires',
      organisation: 'Université publique',
      start: '2016',
      end: '2018',
      details: ['Mention bien'],
    },
  ],
  skills: [
    { name: 'Droit OHADA', level: 5 },
    { name: 'Négociation_contrats', level: 4 },
  ],
  languages: [
    { name: 'Français', level: 'Courant', score: 5 },
    { name: 'Dioula', level: 'Maternelle', score: 5 },
  ],
  interests: ['Lecture', 'Théâtre'],
  references: [
    { name: 'Me Issa SANOU', role: 'Avocat', organisation: 'Barreau', contact: '+226 70 11 22 33' },
  ],
});

function write(out: string, files: Map<string, string | Uint8Array>): void {
  for (const [path, content] of files) {
    mkdirSync(dirname(join(out, path)), { recursive: true });
    writeFileSync(join(out, path), content);
  }
}

function assemble(
  slug: string,
  language: TemplateLanguage,
  values: TemplateFieldValues,
  cvData?: CvData,
): Map<string, string | Uint8Array> {
  const meta = templateStyle(slug);
  if (!meta) throw new Error(`${slug} is not an assembled template`);
  const styleRoot = join(TEMPLATES_DIR, slug, 'common');
  const style = new Map(
    readdirSync(styleRoot, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => {
        const path = join(entry.parentPath, entry.name).slice(styleRoot.length + 1);
        return [path, readFileSync(join(styleRoot, path), 'utf8')] as const;
      }),
  );
  const files: Map<string, string | Uint8Array> = assembleTemplate({
    language,
    templateName: PUBLIC_TEMPLATES.find((item) => item.slug === slug)?.name ?? slug,
    meta,
    styleFiles: style,
    common: commonFiles(),
    values,
    cvData,
  });
  const binaries = commonBinaries();
  for (const [path, source] of assembledBinaries(meta, values, cvData)) {
    const data = binaries.get(source);
    if (data) files.set(path, data);
  }
  return files;
}

/**
 * A choice given on the command line: exactly one of its values, or nothing (the wizard's
 * default). Anything else stops the script with the values it accepts, never a silent default.
 */
function choice<T extends string>(
  kind: string,
  value: string | undefined,
  values: readonly T[],
): T | undefined {
  if (!value) return undefined;
  if ((values as readonly string[]).includes(value)) return value as T;
  const close = values.filter((item) => item.includes(value) || value.includes(item));
  console.error(
    close.length > 1
      ? `assemble.ts: ambiguous ${kind} "${value}": ${close.join(', ')}`
      : `assemble.ts: unknown ${kind} "${value}": expected one of ${values.join(', ')}`,
  );
  process.exit(64);
}

const args = process.argv.slice(2);
if (args[0] === '--all' && args[1]) {
  const out = args[1];
  let count = 0;
  for (const { slug } of PUBLIC_TEMPLATES) {
    const files = templateFiles(slug);
    for (const language of ['fr', 'en'] as const) {
      const variant = new Map(
        [...files]
          .filter(([path]) => path.startsWith(`${language}/`))
          .map(([path, data]) => [path.slice(language.length + 1), data]),
      );
      write(join(out, `${slug}-${language}`), variant);
      count += 1;
    }
  }
  for (const profile of TEMPLATE_PROFILES) {
    const cover: TemplateCover = profile.conformingCover ? 'conforme' : 'design';
    write(
      join(out, `profil-${profile.id}-fr`),
      assemble(WITNESS, 'fr', { profile: profile.id, cover }),
    );
    count += 1;
  }
  write(join(out, 'profil-esi-licence-en'), assemble(WITNESS, 'en', { profile: 'esi-licence' }));
  write(join(out, 'plan-vide-fr'), assemble(WITNESS, 'fr', { domain: 'aucun' }));
  count += 2;
  // CVs: each one without its photo, and the witness with only two sections.
  for (const { slug } of PUBLIC_TEMPLATES.filter((item) => item.category === 'cv')) {
    if (!templateStyle(slug)?.cv) continue;
    write(join(out, `${slug}-sans-photo-fr`), assemble(slug, 'fr', { photo: false }));
    count += 1;
  }
  if (templateStyle(CV_WITNESS)?.cv) {
    write(
      join(out, 'cv-deux-rubriques-fr'),
      assemble(CV_WITNESS, 'fr', { sections: ['experience', 'education'] }),
    );
    count += 1;
    // The wizard v2: a custom palette, every section filled in, no sample left.
    write(join(out, 'cv-perso-fr'), assemble(CV_WITNESS, 'fr', {}, FILLED_CV));
    count += 1;
  }
  console.log(`${count} variants written to ${out}`);
} else {
  // Options of a CV: --sans-photo, --rubriques=experience,education
  const options = args.filter((arg) => arg.startsWith('--'));
  const [slug, language, out, profile, domain, cover] = args.filter((arg) => !arg.startsWith('--'));
  const sections = options.find((arg) => arg.startsWith('--rubriques='))?.slice(12);
  if (!slug || !templateStyle(slug) || (language !== 'fr' && language !== 'en') || !out) {
    console.error(
      'usage: assemble.ts <slug of an assembled template> <fr|en> <out> [profile] [domain] [cover]\n' +
        '       assemble.ts <slug of a CV> <fr|en> <out> [--sans-photo] [--rubriques=experience,education]\n' +
        '       assemble.ts --all <out>',
    );
    process.exit(64);
  }
  const chosen = {
    profile: choice<TemplateProfileId>('profile', profile, TEMPLATE_PROFILE_IDS),
    domain: choice<TemplateDomain>('domain', domain, TEMPLATE_DOMAINS),
    cover: choice<TemplateCover>('cover', cover, TEMPLATE_COVERS),
  };
  const category = templateStyle(slug)!.category;
  if (
    chosen.profile &&
    !(templateProfile(chosen.profile).appliesTo as readonly string[]).includes(category)
  ) {
    console.error(
      `assemble.ts: profile "${chosen.profile}" does not apply to ${category} (${slug})`,
    );
    process.exit(64);
  }
  const files = assemble(slug, language, {
    ...(chosen.profile ? { profile: chosen.profile } : {}),
    ...(chosen.domain ? { domain: chosen.domain } : {}),
    ...(chosen.cover ? { cover: chosen.cover } : {}),
    ...(options.includes('--sans-photo') ? { photo: false } : {}),
    ...(sections !== undefined
      ? { sections: sections.split(',').filter(Boolean) as TemplateFieldValues['sections'] }
      : {}),
  });
  write(out, files);
  console.log(`${files.size} files written to ${out}`);
}
