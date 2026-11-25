import { parseEnv, type TemplatePreviewJob, workerEnvSchema } from '@integris/shared';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { pino } from 'pino';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { CompileDependencies } from './compile.js';
import type { SandboxRequest, SandboxRun } from './sandbox.js';
import { readTar, type TarEntry } from './tar.js';
import { jpegSize, templatePreview } from './template-preview.js';

const ARCHIVE = Buffer.from('PK fake zip bytes');
/** A JPEG header up to its SOF segment, enough for the size. */
const jpeg = (width: number, height: number) =>
  new Uint8Array([
    ...[0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x4a, 0x46],
    ...[0xff, 0xc0, 0x00, 0x11, 0x08, height >> 8, height & 0xff, width >> 8, width & 0xff],
    ...new Array(12).fill(0),
  ]);
const COVER = jpeg(600, 849);
const INSIDE = jpeg(600, 849);
const HASH = 'a'.repeat(64);

describe('template preview', () => {
  let server: Server;
  let origin = '';
  let stored: Map<string, Buffer>;
  let requests: SandboxRequest[];
  let runs: SandboxRun[];

  beforeAll(async () => {
    server = createServer((request, response) =>
      request.url === '/expired'
        ? response.writeHead(403).end()
        : response.writeHead(200).end(ARCHIVE),
    );
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => server.close());
  beforeEach(() => {
    stored = new Map();
    requests = [];
    runs = [];
  });

  const deps = (): CompileDependencies => ({
    env: parseEnv(workerEnvSchema, {
      REDIS_URL: 'redis://127.0.0.1:6379',
      MINIO_ENDPOINT: origin,
      MINIO_WORKER_ACCESS_KEY: 'test',
      MINIO_WORKER_SECRET_KEY: 'test-secret',
    }),
    storage: {
      get: async () => null,
      put: async (bucket, key, body) => void stored.set(`${bucket}/${key}`, Buffer.from(body)),
      delete: async () => undefined,
    },
    runSandbox: async (_limits, request) => {
      requests.push(request);
      return runs.shift()!;
    },
    logger: pino({ level: 'silent' }),
    workerName: 'test-worker',
  });

  const finished = (previews: Uint8Array[], files: TarEntry[] = []): SandboxRun => ({
    kind: 'finished',
    exitCode: previews.length ? 0 : 12,
    durationMs: 900,
    freeKb: 900_000,
    files,
    previews,
  });

  const job = (overrides: Partial<TemplatePreviewJob> = {}): TemplatePreviewJob => ({
    templateId: 't1',
    sourceHash: HASH,
    archiveUrl: `${origin}/archive`,
    archiveBytes: ARCHIVE.length,
    variants: [
      {
        language: 'fr',
        folder: 'fr',
        mainFile: 'main.tex',
        pages: [1, 2],
        outputKeys: ['template-previews/t1/fr.jpg', 'template-previews/t1/fr-2.jpg'],
      },
      {
        language: 'en',
        folder: 'en',
        mainFile: 'main.tex',
        pages: [1, 2],
        outputKeys: ['template-previews/t1/en.jpg', 'template-previews/t1/en-2.jpg'],
      },
    ],
    ...overrides,
  });

  it('sends the archive alone to the sandbox and stores each variant image', async () => {
    runs = [finished([COVER, INSIDE]), finished([])];
    const result = await templatePreview(deps(), 'tpl-t1-aaaa', job());
    expect(result).toEqual({
      previews: {
        fr: {
          pages: ['template-previews/t1/fr.jpg', 'template-previews/t1/fr-2.jpg'],
          width: 600,
          height: 849,
        },
      },
      failures: { en: 'no_pdf' },
      issues: {},
    });
    expect(requests.map((request) => [request.id, request.preview, request.engine])).toEqual([
      ['tpl-t1-aaaa-fr', 'fr', 'PDFLATEX'],
      ['tpl-t1-aaaa-en', 'en', 'PDFLATEX'],
    ]);
    const input = readTar(requests[0]!.input, { maxEntries: 10, maxEntryBytes: 1024 });
    expect(input.map((entry) => entry.name)).toEqual(['template.zip']);
    expect(Buffer.from(input[0]!.data)).toEqual(ARCHIVE);
    expect(stored.get('compile-output/template-previews/t1/fr.jpg')).toEqual(Buffer.from(COVER));
    expect(stored.get('compile-output/template-previews/t1/fr-2.jpg')).toEqual(Buffer.from(INSIDE));
  });

  it('keeps the compile cache of a variant for the projects created from it', async () => {
    const encoder = new TextEncoder();
    runs = [
      finished(
        [COVER],
        [
          { name: 'work/main.aux', data: encoder.encode('\\relax') },
          { name: 'work/main.toc', data: encoder.encode('toc') },
          { name: 'work/main.pdf', data: encoder.encode('%PDF') },
          { name: 'work/notes.txt', data: encoder.encode('not a cache file') },
        ],
      ),
    ];
    const variant = { ...job().variants[0]!, cacheKey: 'template-previews/t1/fr.cache.tar' };
    const result = await templatePreview(deps(), 'j', job({ variants: [variant] }));
    expect(result.previews.fr?.cache).toBe('template-previews/t1/fr.cache.tar');
    const tar = stored.get('compile-output/template-previews/t1/fr.cache.tar')!;
    const names = readTar(tar, { maxEntries: 10, maxEntryBytes: 1024 }).map((entry) => entry.name);
    expect(names.sort()).toEqual(['main.aux', 'main.toc']);
  });

  it('gives slides a landscape card and keeps a one-page document', async () => {
    runs = [finished([jpeg(900, 506)])];
    const result = await templatePreview(deps(), 'j', job({ variants: [job().variants[0]!] }));
    expect(result.previews.fr).toEqual({
      pages: ['template-previews/t1/fr.jpg'],
      width: 900,
      height: 506,
    });
    expect(jpegSize(new Uint8Array([0xff, 0xd8, 0xff, 0xd9]))).toBeNull();
  });

  it('keeps the first TeX errors of a variant that does not compile', async () => {
    const log = [
      './main.tex:12: Undefined control sequence.',
      'l.12 \\titre',
      "./main.tex:20: LaTeX Error: File `logo-univ.png' not found.",
      './main.tex:31: Missing $ inserted.',
      './main.tex:40: Extra }, or forgotten $.',
    ].join('\n');
    runs = [
      finished([], [{ name: 'work/main.log', data: new TextEncoder().encode(log) }]),
      finished([], [{ name: 'work/main.pdf', data: new TextEncoder().encode('%PDF-1.5') }]),
    ];
    const result = await templatePreview(deps(), 'j', job());
    expect(result.failures).toEqual({ fr: 'compile_error', en: 'internal' });
    expect(result.issues?.fr).toEqual([
      {
        id: 'undefined_control_sequence',
        file: 'main.tex',
        line: 12,
        args: { command: '\\titre' },
      },
      { id: 'missing_file', file: 'main.tex', line: 20, args: { file: 'logo-univ.png' } },
      { id: 'missing_dollar', file: 'main.tex', line: 31, args: {} },
    ]);
    expect(result.issues?.en).toBeUndefined();
  });

  it('never stores something that is not a JPEG', async () => {
    runs = [finished([new TextEncoder().encode('<svg onload=alert(1)>')])];
    const result = await templatePreview(deps(), 'j', job({ variants: [job().variants[0]!] }));
    expect(result.failures).toEqual({ fr: 'no_pdf' });
    // A good cover with a bad second page: nothing is kept either.
    runs = [finished([COVER, new TextEncoder().encode('<svg/>')])];
    const mixed = await templatePreview(deps(), 'j', job({ variants: [job().variants[0]!] }));
    expect(mixed.failures).toEqual({ fr: 'no_pdf' });
    expect(stored.size).toBe(0);
  });

  it('reports an expired link, a foreign URL and sandbox limits as results', async () => {
    expect(
      (await templatePreview(deps(), 'j', job({ archiveUrl: `${origin}/expired` }))).failures,
    ).toEqual({ fr: 'sources_unavailable', en: 'sources_unavailable' });
    expect(
      (await templatePreview(deps(), 'j', job({ archiveUrl: 'http://example.org/a' }))).failures,
    ).toEqual({ fr: 'internal', en: 'internal' });
    runs = [
      { kind: 'timeout', durationMs: 120_000 },
      { kind: 'memory', durationMs: 5 },
    ];
    expect((await templatePreview(deps(), 'j', job())).failures).toEqual({
      fr: 'timeout',
      en: 'memory',
    });
    expect(requests).toHaveLength(2);
  });

  it('refuses a main file outside the variant and invalid jobs', async () => {
    const bad = job({ variants: [{ ...job().variants[0]!, mainFile: '../main.tex' }] });
    expect((await templatePreview(deps(), 'j', bad)).failures).toEqual({ fr: 'internal' });
    expect(await templatePreview(deps(), 'j', { templateId: 't1' })).toEqual({
      previews: {},
      failures: {},
      issues: {},
    });
    expect(requests).toEqual([]);
  });
});
