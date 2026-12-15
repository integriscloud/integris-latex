import {
  CV_SECTIONS,
  cvDataSchema,
  letterDataSchema,
  writeCvData,
  writeLetterData,
} from '@integris/shared';
import type { Locale } from 'next-intl';
import { getTranslations } from 'next-intl/server';
import { DEMO_CV, DEMO_LETTER } from './demo-data';
import { DEMO_SOURCES } from './demo-sources';
import type { DemoScreen } from './DemoWizard';
import type { DemoDoc, HeroDemoLabels } from './HeroDemo';

/** Lines of a data file the wizard wrote, from its first line starting with `from`. */
function excerpt(text: string, from: string, count = 15): string[] {
  const lines = text.split('\n');
  const start = Math.max(
    0,
    lines.findIndex((line) => line.startsWith(from)),
  );
  return lines.slice(start, start + count);
}

/**
 * The wizards' screens shown by the home page's demonstrations, in the language of the page: their
 * real labels (the wizards' own messages) and the fictional answers of demo-data.ts, the same
 * that compiled the pictures of public/home/docs. A few screens of each wizard, in order, with
 * their real place ("Étape 5 sur 11"); those marked `short` also play on phones.
 */
export async function demoScreens(locale: Locale): Promise<{
  cv: DemoScreen[];
  letter: DemoScreen[];
  thesis: DemoScreen[];
}> {
  const cv = await getTranslations({ locale, namespace: 'CvWizard' });
  const letter = await getTranslations({ locale, namespace: 'LetterWizard' });
  const templates = await getTranslations({ locale, namespace: 'Templates' });
  const data = cvDataSchema.parse(DEMO_CV[locale]);
  const mail = letterDataSchema.parse(DEMO_LETTER[locale]);
  const fr = locale === 'fr';
  const step = (current: number, total: number) => ({
    text: cv('progress', { current, total }),
    current,
    total,
  });
  const cvField = (field: 'author' | 'jobTitle' | 'phone' | 'email' | 'city') => ({
    label: cv(`fields.${field}`),
    value: data[field],
  });
  const letterField = (field: keyof typeof mail & string, long = false) => ({
    label: letter(`fields.${field}` as 'fields.author'),
    value: String(mail[field]),
    long,
  });

  return {
    cv: [
      {
        progress: step(1, 11),
        name: cv('steps.style'),
        palette: cv('style.palette'),
        photo: { label: cv('style.photoUpload'), src: '/home/docs/photo-96.webp' },
      },
      {
        progress: step(2, 11),
        name: cv('steps.identity'),
        fields: [cvField('author'), cvField('jobTitle')],
        short: true,
      },
      {
        progress: step(3, 11),
        name: cv('steps.contact'),
        fields: [cvField('phone'), cvField('email'), cvField('city')],
      },
      {
        progress: step(5, 11),
        name: cv('steps.experience'),
        items: data.experience.map((entry) => ({
          title: entry.title,
          detail: `${entry.organisation} · ${entry.start} – ${entry.current ? cv('entry.now') : entry.end}`,
        })),
        add: cv('experience.add'),
        short: true,
      },
      {
        progress: step(7, 11),
        name: cv('steps.skills'),
        items: data.skills.map((skill) => ({ title: skill.name, level: skill.level })),
        add: cv('skills.add'),
        short: true,
      },
      {
        progress: step(11, 11),
        name: cv('steps.review'),
        note: cv('review.complete'),
        fields: [{ label: cv('review.name'), value: fr ? 'Mon CV' : 'My CV' }],
        create: cv('review.create'),
        short: true,
      },
    ],
    letter: [
      {
        progress: step(2, 8),
        name: letter('steps.sender'),
        fields: [letterField('author'), letterField('city'), letterField('email')],
        short: true,
      },
      {
        progress: step(3, 8),
        name: letter('steps.recipient'),
        fields: [letterField('recipient'), letterField('company'), letterField('department')],
      },
      {
        progress: step(4, 8),
        name: letter('steps.position'),
        fields: [letterField('jobTitle')],
        items: mail.strengths.map((title) => ({ title })),
        add: letter('lists.strengths.add'),
        short: true,
      },
      {
        progress: step(6, 8),
        name: letter('steps.motivation'),
        fields: [
          {
            label: letter('lists.motivation.item', { number: 1 }),
            value: mail.motivation[0]!,
            long: true,
          },
        ],
        short: true,
      },
      {
        progress: step(8, 8),
        name: letter('steps.review'),
        note: letter('review.complete'),
        fields: [{ label: cv('review.name'), value: fr ? 'Ma lettre' : 'My letter' }],
        create: letter('review.create'),
        short: true,
      },
    ],
    thesis: [
      {
        name: templates('wizard.fields'),
        fields: [
          {
            label: templates('fields.title'),
            value: fr
              ? 'Gestion des eaux pluviales en milieu urbain'
              : 'Stormwater management in urban areas',
          },
          { label: templates('fields.author'), value: 'Alex Démo' },
          {
            label: templates('fields.institution'),
            value: fr ? 'Université Exemple' : 'Example University',
          },
          {
            label: templates('fields.supervisor'),
            value: fr ? 'Pr Encadrant Démo' : 'Prof. Supervisor Démo',
          },
        ],
        create: templates('wizard.submit'),
        short: true,
      },
    ],
  };
}

/**
 * What the demonstration of the hero shows, in the language of the page: the real labels of the
 * gallery, the wizards and the editor (their own messages), the data files the wizards write, and
 * the pages compiled from the same fictional data.
 */
export async function heroDemoProps(locale: Locale): Promise<{
  labels: HeroDemoLabels;
  docs: DemoDoc[];
  thumbs: { name: string; src: string }[];
}> {
  const t = await getTranslations({ locale, namespace: 'Landing.demo' });
  const templates = await getTranslations({ locale, namespace: 'Templates' });
  const cv = await getTranslations({ locale, namespace: 'CvWizard' });
  const editor = await getTranslations({ locale, namespace: 'Editor' });
  const page = (name: string, number = 1) => `/home/docs/${name}-${locale}-${number}`;
  const fr = locale === 'fr';
  const screens = await demoScreens(locale);
  const cvFile = writeCvData({
    data: cvDataSchema.parse(DEMO_CV[locale]),
    header: { language: locale },
    offered: CV_SECTIONS.filter((section) => section !== 'publications'),
    samples: new Map(),
  });
  const letterFile = writeLetterData({
    data: letterDataSchema.parse(DEMO_LETTER[locale]),
    header: { kind: 'letter', language: locale },
    samples: new Map(),
  });

  return {
    labels: {
      label: t('label'),
      product: t('product'),
      steps: { gallery: t('steps.gallery'), wizard: t('steps.wizard'), editor: t('steps.editor') },
      search: templates('gallery.search'),
      previous: cv('nav.previous'),
      next: cv('nav.next'),
      compile: editor('compileAction'),
      compiling: editor('compileRunning', { seconds: 3 }),
      compiled: editor('compileSucceeded', { seconds: fr ? '4,8' : '4.8' }),
      download: editor('pdfViewer.download'),
      noPdf: editor('pdfEmpty'),
    },
    // The gallery (template names as it shows them): the three documents first, then others.
    thumbs: [
      { name: 'Sève', src: page('cv') },
      { name: 'Sève — lettre', src: page('lettre') },
      { name: 'Toge', src: page('memoire') },
      { name: 'Doctorale', src: page('these') },
      { name: 'Carnet', src: page('stage') },
      { name: 'Article scientifique', src: page('article') },
    ],
    docs: [
      {
        thumb: 0,
        screens: screens.cv,
        file: 'cv-donnees.tex',
        code: excerpt(cvFile, '\\renewcommand{\\Nom}'),
        pages: [page('cv')],
      },
      {
        thumb: 1,
        screens: screens.letter,
        file: 'lettre-donnees.tex',
        code: excerpt(letterFile, '\\renewcommand{\\Nom}'),
        pages: [page('lettre')],
      },
      {
        thumb: 2,
        screens: screens.thesis,
        file: 'main.tex',
        code: DEMO_SOURCES[locale].memoire,
        pages: [page('memoire'), page('memoire', 7), page('memoire', 12)],
      },
    ],
  };
}
