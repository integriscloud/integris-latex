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
  assembleTemplate,
  TEMPLATE_PROFILES,
  type TemplateCover,
  type TemplateDomain,
  type TemplateFieldValues,
  type TemplateLanguage,
  type TemplateProfileId,
} from '@integris/shared';
import {
  commonFiles,
  PUBLIC_TEMPLATES,
  TEMPLATES_DIR,
  templateFiles,
  templateStyle,
} from './seed-data/templates.js';

/** Template every profile is checked with. */
const WITNESS = 'memoire';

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
): Map<string, string> {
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
  return assembleTemplate({
    language,
    templateName: PUBLIC_TEMPLATES.find((item) => item.slug === slug)?.name ?? slug,
    meta,
    styleFiles: style,
    common: commonFiles(),
    values,
  });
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
  console.log(`${count + 2} variants written to ${out}`);
} else {
  const [slug, language, out, profile, domain, cover] = args;
  if (!slug || !templateStyle(slug) || (language !== 'fr' && language !== 'en') || !out) {
    console.error(
      'usage: assemble.ts <slug of an assembled template> <fr|en> <out> [profile] [domain] [cover]\n' +
        '       assemble.ts --all <out>',
    );
    process.exit(64);
  }
  const files = assemble(slug, language, {
    ...(profile ? { profile: profile as TemplateProfileId } : {}),
    ...(domain ? { domain: domain as TemplateDomain } : {}),
    ...(cover ? { cover: cover as TemplateCover } : {}),
  });
  write(out, files);
  console.log(`${files.size} files written to ${out}`);
}
