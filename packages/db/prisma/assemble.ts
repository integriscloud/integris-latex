// Writes template projects into folders, as the platform creates them (docs/spec.md, "Lot
// Perfectionnement V1", point 7), for checking them with TeX:
//   pnpm --filter @integris/db exec tsx prisma/assemble.ts <slug> <fr|en> <out> [profile] [domain] [cover]
//     one assembled template, with the wizard's choices;
//   pnpm --filter @integris/db exec tsx prisma/assemble.ts --all <out>
//     every variant the CI compiles (scripts/check-templates.mjs): each template in each language
//     as the gallery shows it, then each profile with the witness template and its conforming cover,
//     and the commented empty plan. One folder per variant: <out>/<name>/.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import {
  assembledBinaries,
  assembleTemplate,
  TEMPLATE_PROFILES,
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
/** CV checked with a reduced choice of sections. */
const CV_WITNESS = 'cv';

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
  });
  const binaries = commonBinaries();
  for (const [path, source] of assembledBinaries(meta, values)) {
    const data = binaries.get(source);
    if (data) files.set(path, data);
  }
  return files;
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
  const files = assemble(slug, language, {
    ...(profile ? { profile: profile as TemplateProfileId } : {}),
    ...(domain ? { domain: domain as TemplateDomain } : {}),
    ...(cover ? { cover: cover as TemplateCover } : {}),
    ...(options.includes('--sans-photo') ? { photo: false } : {}),
    ...(sections !== undefined
      ? { sections: sections.split(',').filter(Boolean) as TemplateFieldValues['sections'] }
      : {}),
  });
  write(out, files);
  console.log(`${files.size} files written to ${out}`);
}
