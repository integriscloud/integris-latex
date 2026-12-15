import {
  CV_DATA_FILE,
  CV_SAMPLES_FILE,
  cvDataSchema,
  type CvSamples,
  writeCvData,
  writeCvSamples,
} from '@integris/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import type { PrismaService } from '../prisma/prisma.service.js';
import type { StorageService } from '../storage/storage.service.js';
import { CvFormService } from './cv-form.service.js';
import type { FilesService } from './files.service.js';
import type { ProjectsService } from './projects.service.js';
import type { TemplateFilesService } from './template-files.service.js';

const encoder = new TextEncoder();
const decoder = new TextDecoder();
const offered = [
  'experience',
  'education',
  'skills',
  'languages',
  'interests',
  'references',
] as const;
const samples: CvSamples = new Map([
  ['author', 'Moussa ILBOUDO'],
  ['experience', '\\Experience{Chef de projet}{ONG}{Ouagadougou}{2021}{\\EnCours}{}'],
  ['interests', '\\Interet{Lecture}'],
]);
const layout = JSON.stringify({
  sample: 'standard',
  aside: [],
  ats: true,
  fontSize: 10,
  person: { name: 'Moussa ILBOUDO', gender: 'm' },
});
const main = `% @integris-style integris-cv\n% @integris-category cv\n% @integris-cv ${layout}\n% Ma mise en page\n\\documentclass{article}`;

describe('CV form of a project', () => {
  let files: Map<string, string>;
  let uploads: string[];
  let role: 'edit' | 'none';

  const service = new CvFormService(
    {
      client: {
        projectFile: {
          findMany: async () =>
            [...files.keys()].map((path, index) => ({
              id: `f${index}`,
              path,
              kind: 'TEXT',
              storageKey: `k${index}`,
              sizeBytes: files.get(path)!.length,
            })),
        },
      },
    } as unknown as PrismaService,
    {} as StorageService,
    {
      require: async () => {
        if (role === 'none') throw new Error('forbidden');
        return { project: { id: 'p1', mainFilePath: 'main.tex', templateId: 't1' } };
      },
      access: async () => ({ project: { id: 'p1', mainFilePath: 'main.tex' } }),
    } as unknown as ProjectsService,
    {
      storedText: async (_project: string, fileId: string) =>
        encoder.encode([...files.values()][Number(fileId.slice(1))]!),
      upload: async (_user: string, _project: string, path: string, bytes: Uint8Array) => {
        uploads.push(path);
        files.set(path, decoder.decode(bytes));
      },
    } as unknown as FilesService,
    { library: async () => [] } as unknown as TemplateFilesService,
  );

  beforeEach(() => {
    role = 'edit';
    uploads = [];
    files = new Map([
      ['main.tex', main],
      [CV_SAMPLES_FILE, writeCvSamples(samples, offered, 'fr')],
      [
        CV_DATA_FILE,
        writeCvData({
          data: cvDataSchema.parse({ photo: false }),
          header: { language: 'fr', template: 't1' },
          offered,
          samples,
        }),
      ],
    ]);
  });

  it('reads the data back with the layout of main.tex', async () => {
    const form = await service.get('u1', 'p1');
    expect(form).toMatchObject({ status: 'intact', language: 'fr', templateId: 't1', ats: true });
    if ('kind' in form) throw new Error('not a CV');
    expect(form.sections).toEqual([...offered]);
    expect(form.pending).toEqual(['author', 'experience', 'interests']);
    expect(await service.pending('u1', 'p1')).toEqual(form.pending);
  });

  it('only writes cv-donnees.tex, main.tex keeps its layout', async () => {
    const form = await service.get('u1', 'p1');
    const saved = await service.save('u1', 'p1', {
      data: cvDataSchema.parse({ photo: false, author: 'Awa KABORÉ', interests: ['Théâtre'] }),
      fingerprint: form.fingerprint,
      confirm: false,
    });
    expect(uploads).toEqual([CV_DATA_FILE]);
    expect(files.get('main.tex')).toBe(main);
    expect(files.get(CV_DATA_FILE)).toContain('\\renewcommand{\\Nom}{Awa KABORÉ} % @field author');
    expect(saved.pending).toEqual(['experience']);
    expect(saved.status).toBe('intact');
  });

  it('asks a confirmation before replacing a file edited by hand', async () => {
    const form = await service.get('u1', 'p1');
    files.set(
      CV_DATA_FILE,
      files.get(CV_DATA_FILE)!.replace('\\Interet{Lecture}', '\\Interet{Cinéma}'),
    );
    expect((await service.get('u1', 'p1')).status).toBe('modified');
    const data = cvDataSchema.parse({ photo: false });
    await expect(
      service.save('u1', 'p1', { data, fingerprint: form.fingerprint, confirm: false }),
    ).rejects.toMatchObject({ response: { code: 'data_file_modified' } });
    expect(uploads).toEqual([]);
    await service.save('u1', 'p1', { data, fingerprint: form.fingerprint, confirm: true });
    expect(uploads).toEqual([CV_DATA_FILE]);
  });

  it('previews only a CV whose main.tex keeps its layout', async () => {
    files.set('main.tex', '\\documentclass{article}\\loop\\iftrue\\repeat');
    await expect(
      service.previewSources('u1', 'p1', cvDataSchema.parse({ photo: false })),
    ).rejects.toMatchObject({ response: { code: 'not_a_cv' } });
  });

  it('answers "no data file" for a project without one', async () => {
    files.delete(CV_DATA_FILE);
    await expect(service.get('u1', 'p1')).rejects.toMatchObject({
      response: { code: 'data_file_missing' },
    });
    expect(await service.pending('u1', 'p1')).toEqual([]);
  });
});
