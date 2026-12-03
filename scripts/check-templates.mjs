#!/usr/bin/env node
// Compiles every language variant of every public template in the TeX Live image (docs/spec.md,
// "Lot Perfectionnement V1"), plus each institution profile with a witness template and the empty
// plan (point 7), from the projects the platform creates (packages/db/prisma/assemble.ts --all):
//   1. cold, as the preview job does: every pass of latexmk, within 20 s (under half the Free
//      plan's compile time);
//   2. as the first compilation of a project created from the template: fresh sources whose title
//      the wizard changed, with the cache of the cold run (aux, toc, bbl…), within 8 s.
// Like the platform's time limit, only latexmk is timed, inside the container.
// The CI runs it in shards, in parallel: node scripts/check-templates.mjs --shard 2/4
// Locally: node scripts/check-templates.mjs [--only memoire-fr,profil-burkina-fr] [--runtime runsc]
// Other combinations, assembled beforehand (assemble.ts, one folder each): --from <folder>

import { execFile } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);
const DB = new URL('../packages/db/', import.meta.url).pathname;
const IMAGE = process.env.TEXLIVE_IMAGE ?? 'integris/texlive:2026';
// Well under the Free plan's compile time (45 s): a student's own chapters come on top.
const COLD_SECONDS = Number(process.env.TEMPLATE_COLD_SECONDS ?? 20);
// First compilation of a project created from the template (docs/spec.md).
const FIRST_SECONDS = Number(process.env.TEMPLATE_FIRST_SECONDS ?? 8);
// Files of the compile cache given to a project created from a template (apps/worker compile.ts).
const CACHE = /\.(aux|bbl|bcf|blg|toc|lof|lot|out|idx|ind|ilg|nav|snm|run\.xml|fls|fdb_latexmk)$/;

const args = process.argv.slice(2);
const option = (name) => {
  const index = args.indexOf(`--${name}`);
  return index >= 0 ? args[index + 1] : undefined;
};
const [shard, shards] = (option('shard') ?? '1/1').split('/').map(Number);
const only = option('only')?.split(',');
const runtime = option('runtime');
const from = option('from');

/** Every variant, as a project folder written by the assembly script: { name, folder }. */
async function variants(root) {
  if (!from) await run('pnpm', ['exec', 'tsx', 'prisma/assemble.ts', '--all', root], { cwd: DB });
  const names = readdirSync(root)
    .sort()
    .filter((name) => statSync(join(root, name)).isDirectory());
  // A name of --only that is no variant is an error, not a run that checks nothing.
  const unknown = (only ?? []).filter((name) => !names.includes(name));
  if (unknown.length) {
    throw new Error(
      `--only: no variant named ${unknown.join(', ')} (variants: ${names.join(', ')})`,
    );
  }
  return names
    .filter((name) => !only || only.includes(name))
    .map((name) => ({ name, folder: join(root, name) }))
    .filter((_, index) => index % shards === shard - 1);
}

/** Copy of the variant's sources in a new folder the container user can write. */
async function sources(name, folder) {
  const work = mkdtempSync(join(tmpdir(), `template-${name}-`));
  cpSync(folder, work, { recursive: true });
  return work;
}

/** latexmk in the container: { ok, seconds, passes } (time measured inside the container). */
async function latexmk(work) {
  await run('chmod', ['-R', 'a+rwX', work]);
  const script =
    's=$(date +%s%N); latexmk -norc -r /opt/integris/latexmkrc -pdf -interaction=nonstopmode ' +
    '-file-line-error main.tex >latexmk.out 2>&1; c=$?; e=$(date +%s%N); ' +
    'echo "$c $(( (e - s) / 1000000 )) $(grep -c "applying rule .pdflatex" latexmk.out)"';
  const { stdout } = await run(
    'docker',
    [
      'run',
      '--rm',
      '--network=none',
      ...(runtime ? [`--runtime=${runtime}`] : []),
      '--user',
      `${process.getuid()}:${process.getgid()}`,
      '-e',
      'HOME=/tmp',
      '-v',
      `${work}:/w`,
      '-w',
      '/w',
      '--entrypoint',
      'sh',
      IMAGE,
      '-c',
      script,
    ],
    { maxBuffer: 1 << 20 },
  );
  const [code, ms, passes] = stdout.trim().split(' ').map(Number);
  return { ok: code === 0 && existsSync(join(work, 'main.pdf')), seconds: ms / 1000, passes };
}

/** What the start wizard does: a new value on the title line. */
function changeTitle(work) {
  const main = join(work, 'main.tex');
  const text = readFileSync(main, 'utf8');
  writeFileSync(
    main,
    text.replace(/^(.*\{)[^{}]*(\}[ \t]*%[ \t]*@field[ \t]+title\b.*)$/m, '$1Un autre titre$2'),
  );
}

async function check({ name, folder }) {
  const cold = await sources(name, folder);
  const first = await sources(name, folder);
  try {
    const coldRun = await latexmk(cold);
    changeTitle(first);
    for (const name of readdirSync(cold).filter((file) => CACHE.test(file))) {
      cpSync(join(cold, name), join(first, name));
    }
    const firstRun = coldRun.ok ? await latexmk(first) : { ok: false, seconds: 0, passes: 0 };
    const log = existsSync(join(first, 'main.log'))
      ? readFileSync(join(first, 'main.log'), 'utf8')
      : '';
    const problems = [
      !coldRun.ok && 'cold compile failed',
      WARNINGS.test(log) && `log warning: ${WARNINGS.exec(log)[0]}`,
      coldRun.seconds > COLD_SECONDS && `cold compile over ${COLD_SECONDS} s`,
      coldRun.ok && !firstRun.ok && 'first compile failed',
      firstRun.seconds > FIRST_SECONDS && `first compile over ${FIRST_SECONDS} s`,
    ].filter(Boolean);
    console.log(
      `${problems.length ? 'FAIL' : 'ok  '} ${name}  cold ${coldRun.seconds.toFixed(1)} s ` +
        `(${coldRun.passes} passes)  first ${firstRun.seconds.toFixed(1)} s (${firstRun.passes} pass)` +
        (problems.length ? `  ${problems.join(', ')}` : ''),
    );
    return !problems.length;
  } finally {
    rmSync(cold, { recursive: true, force: true });
    rmSync(first, { recursive: true, force: true });
  }
}

// LaTeX warnings a student would see in the log of a new project: none is acceptable.
const WARNINGS =
  /There were undefined references|Please \(re\)run|Citation .* undefined|Reference .* undefined/;

const root = mkdtempSync(join(tmpdir(), 'templates-'));
const results = [];
try {
  for (const variant of await variants(from ?? root)) results.push(await check(variant));
} finally {
  rmSync(root, { recursive: true, force: true });
}
const failed = results.filter((ok) => !ok).length;
console.log(
  `${results.length - failed}/${results.length} variants: cold within ${COLD_SECONDS} s, ` +
    `first compilation of a new project within ${FIRST_SECONDS} s.`,
);
process.exit(failed ? 1 : 0);
