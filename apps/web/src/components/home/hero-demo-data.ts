import type { Locale } from 'next-intl';
import { getTranslations } from 'next-intl/server';
import { DEMO_SOURCES } from './demo-sources';
import type { DemoDoc, HeroDemoLabels } from './HeroDemo';

/**
 * What the demonstration of the hero shows, in the language of the page: the real labels of the
 * gallery, the wizards and the editor (their own messages), and the fictional answers of the
 * compiled pictures of public/home/docs (made from the templates with the same answers).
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
  const docs = (name: string) => `/home/docs/${name}-${locale}-1`;
  const fr = locale === 'fr';
  const sources = DEMO_SOURCES[locale];

  return {
    labels: {
      label: t('label'),
      product: t('product'),
      steps: { gallery: t('steps.gallery'), wizard: t('steps.wizard'), editor: t('steps.editor') },
      search: templates('gallery.search'),
      photo: cv('style.photoLegend'),
      compile: editor('compileAction'),
      compiling: editor('compileRunning', { seconds: 3 }),
      compiled: editor('compileSucceeded', { seconds: fr ? '4,8' : '4.8' }),
      download: editor('pdfViewer.download'),
      noPdf: editor('pdfEmpty'),
    },
    // The gallery (template names as it shows them): the three documents first, then others.
    thumbs: [
      { name: 'Sève', src: docs('cv') },
      { name: 'Sève — lettre', src: docs('lettre') },
      { name: 'Toge', src: docs('memoire') },
      { name: 'Doctorale', src: docs('these') },
      { name: 'Carnet', src: docs('stage') },
      { name: 'Article scientifique', src: docs('article') },
    ],
    docs: [
      {
        thumb: 0,
        fields: [
          { label: cv('fields.author'), value: 'Alex DÉMO' },
          {
            label: cv('fields.jobTitle'),
            value: fr ? 'Gestionnaire de projets de développement' : 'Development project manager',
          },
          {
            label: cv('fields.email'),
            value: fr ? 'alex.demo@exemple.com' : 'alex.demo@example.com',
          },
          { label: cv('fields.city'), value: 'Ouagadougou, Burkina Faso' },
        ],
        photo: true,
        create: cv('review.create'),
        file: 'cv-donnees.tex',
        code: sources.cv,
        pdf: docs('cv'),
      },
      {
        thumb: 1,
        fields: [
          { label: templates('letter.fields.author'), value: 'Alex DÉMO' },
          {
            label: templates('letter.fields.company'),
            value: fr ? "Organisation Exemple pour l'eau" : 'Example Water Organisation',
          },
          {
            label: templates('letter.fields.recipient'),
            value: fr ? 'Madame la Directrice des ressources humaines' : 'Human Resources Director',
          },
          {
            label: templates('letter.fields.jobTitle'),
            value: fr ? 'Gestionnaire de projets de développement' : 'Development project manager',
          },
        ],
        photo: false,
        create: templates('wizard.submit'),
        file: 'main.tex',
        code: sources.lettre,
        pdf: docs('lettre'),
      },
      {
        thumb: 2,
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
        photo: false,
        create: templates('wizard.submit'),
        file: 'main.tex',
        code: sources.memoire,
        pdf: docs('memoire'),
      },
    ],
  };
}
