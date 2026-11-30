import {
  COMPILE_OUTPUT_BUCKET,
  normalizeProjectPath,
  parseLatexLog,
  TEMPLATE_PREVIEW_ISSUES,
  TEMPLATE_PREVIEW_SECONDS,
  templatePreviewJobSchema,
  type TemplatePreviewIssue,
  type TemplatePreviewResult,
} from '@integris/shared';
import { type CompileDependencies, isCacheFile, MAX_CACHE_BYTES } from './compile.js';
import { readExactly, SourcesError } from './sources.js';
import { writeTar } from './tar.js';

/** Largest preview image kept (a 600 px JPEG weighs about 20 to 80 KB). */
const MAX_PREVIEW_BYTES = 2 * 1024 * 1024;
const DOWNLOAD_TIMEOUT_MS = 60_000;

const isJpeg = (data: Uint8Array) =>
  data.length > 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff;

/** Width and height of a baseline or progressive JPEG (its SOF segment), or null. */
export function jpegSize(data: Uint8Array): { width: number; height: number } | null {
  let at = 2;
  while (at + 9 < data.length) {
    if (data[at] !== 0xff) return null;
    const marker = data[at + 1]!;
    const length = (data[at + 2]! << 8) | data[at + 3]!;
    // SOF0 to SOF15, except DHT (C4), JPG (C8) and DAC (CC).
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      const height = (data[at + 5]! << 8) | data[at + 6]!;
      const width = (data[at + 7]! << 8) | data[at + 8]!;
      return width && height ? { width, height } : null;
    }
    if (length < 2) return null;
    at += 2 + length;
  }
  return null;
}

/** Job name of the main file: TeX writes `<job>.pdf` and `<job>.log` in the working directory. */
const jobNameOf = (mainFile: string) =>
  mainFile.slice(mainFile.lastIndexOf('/') + 1).replace(/\.tex$/i, '');

/** First errors of a TeX log, as the editor shows them (translated by the app). */
function firstErrors(log: Uint8Array | undefined): TemplatePreviewIssue[] {
  if (!log) return [];
  return parseLatexLog(Buffer.from(log).toString('utf8'))
    .issues.filter((issue) => issue.severity === 'error')
    .slice(0, TEMPLATE_PREVIEW_ISSUES)
    .map(({ id, file, line, args }) => ({ id, file, line, args }));
}

async function downloadArchive(
  url: string,
  size: number,
  minioOrigin: string,
): Promise<Uint8Array> {
  if (new URL(url).origin !== minioOrigin) throw new SourcesError('invalid', 'URL outside storage');
  let response: Response;
  try {
    response = await fetch(url, {
      redirect: 'error',
      signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
    });
  } catch {
    throw new SourcesError('unavailable', 'Download failed');
  }
  if (!response.ok) {
    await response.body?.cancel();
    throw new SourcesError('unavailable', `Download answered ${response.status}`);
  }
  return readExactly(response, size);
}

/**
 * First-page previews of a template for the gallery (docs/spec.md, "Lot Perfectionnement V1"):
 * the template ZIP is sent to the ordinary sandbox, which unpacks it, compiles each language
 * variant with pdfLaTeX and draws its first page with Ghostscript. The images go to compile-output
 * under the keys chosen by the API. Every failure is a result, never an exception; a variant that
 * TeX could not compile comes with its first errors.
 */
export async function templatePreview(
  deps: CompileDependencies,
  jobId: string,
  data: unknown,
): Promise<TemplatePreviewResult> {
  const { env, storage, logger, workerName } = deps;
  const issues: NonNullable<TemplatePreviewResult['issues']> = {};
  const result: TemplatePreviewResult = { previews: {}, failures: {}, issues };
  const parsed = templatePreviewJobSchema.safeParse(data);
  if (!parsed.success) {
    logger.error('invalid template preview job data');
    return result;
  }
  const job = parsed.data;
  const log = logger.child({ templateId: job.templateId });
  const failAll = (
    failure: TemplatePreviewResult['failures'][keyof TemplatePreviewResult['failures']],
  ) => {
    for (const variant of job.variants) result.failures[variant.language] = failure;
    return result;
  };

  if (job.archiveBytes > (env.COMPILE_WORKDIR_MB * 1024 * 1024) / 4)
    return failAll('output_too_large');
  let archive: Uint8Array;
  try {
    archive = await downloadArchive(
      job.archiveUrl,
      job.archiveBytes,
      new URL(env.MINIO_ENDPOINT).origin,
    );
  } catch (error) {
    if (!(error instanceof SourcesError)) throw error;
    log.warn({ reason: error.reason, detail: error.message }, 'template archive refused');
    return failAll(error.reason === 'invalid' ? 'internal' : 'sources_unavailable');
  }
  const input = writeTar([{ name: 'template.zip', data: archive }]);

  for (const variant of job.variants) {
    if (
      normalizeProjectPath(variant.mainFile) !== variant.mainFile ||
      !/\.tex$/i.test(variant.mainFile)
    ) {
      result.failures[variant.language] = 'internal';
      continue;
    }
    const run = await deps.runSandbox(env, {
      // Container name: the job id is "tpl-<template>-<hash>", ids and hex only.
      id: `${jobId.replace(/[^A-Za-z0-9_-]/g, '')}-${variant.language}`,
      worker: workerName,
      engine: 'PDFLATEX',
      mainFile: variant.mainFile,
      seconds: variant.seconds ?? TEMPLATE_PREVIEW_SECONDS,
      input,
      preview: variant.folder,
      previewPages: variant.pages,
    });
    log.info({ language: variant.language, result: run.kind }, 'template preview done');
    if (run.kind === 'failed') {
      log.error({ detail: run.detail }, 'sandbox failed');
      result.failures[variant.language] = 'internal';
      continue;
    }
    if (run.kind !== 'finished') {
      result.failures[variant.language] = run.kind;
      continue;
    }
    // Only JPEG images of a sane size are kept, the cover first: nothing else is ever stored.
    const drawn = run.previews.slice(0, variant.outputKeys.length);
    const pages = drawn.filter((page) => isJpeg(page) && page.length <= MAX_PREVIEW_BYTES);
    const size = pages.length === drawn.length && pages[0] ? jpegSize(pages[0]) : null;
    if (!size || size.width > 4000 || size.height > 4000) {
      const jobName = jobNameOf(variant.mainFile);
      const results = new Map(run.files.map((entry) => [entry.name.slice('work/'.length), entry]));
      const errors = firstErrors(results.get(`${jobName}.log`)?.data);
      const pdf = results.get(`${jobName}.pdf`)?.data;
      // A PDF without an image: Ghostscript failed on it, not the template.
      result.failures[variant.language] = errors.length
        ? 'compile_error'
        : pdf?.length
          ? 'internal'
          : 'no_pdf';
      if (errors.length) issues[variant.language] = errors;
      continue;
    }
    const keys = variant.outputKeys.slice(0, pages.length);
    for (const [index, page] of pages.entries()) {
      await storage.put(COMPILE_OUTPUT_BUCKET, keys[index]!, page, 'image/jpeg');
    }
    // The compile cache (aux, toc, bbl…) goes to the projects created from the template: their
    // first compilation then needs one pass. Only cache files at project paths are kept.
    const cache = run.files
      .map((entry) => ({ name: entry.name.slice('work/'.length), data: entry.data }))
      .filter(({ name }) => normalizeProjectPath(name) === name && isCacheFile(name));
    const archive = cache.length ? writeTar(cache) : null;
    const cacheKey =
      variant.cacheKey && archive && archive.length <= MAX_CACHE_BYTES
        ? variant.cacheKey
        : undefined;
    if (cacheKey) await storage.put(COMPILE_OUTPUT_BUCKET, cacheKey, archive!, 'application/x-tar');
    result.previews[variant.language] = {
      pages: keys,
      ...size,
      ...(cacheKey ? { cache: cacheKey } : {}),
    };
  }
  return result;
}
