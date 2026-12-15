import type { TemplateSummary } from '@integris/shared';
import type { Locale } from 'next-intl';
import { getTranslations } from 'next-intl/server';
import { getPathname } from '../../i18n/navigation';
import type { DemoScreen } from './DemoWizard';
import type { DocGalleryLabels, GalleryDoc } from './DocGallery';
import { demoScreens } from './hero-demo-data';

/** The types of documents shown, each with its real template (gallery name) and its pages. */
const TYPES = [
  { id: 'memoire', template: 'Toge', pages: [1, 7, 12] },
  { id: 'these', template: 'Doctorale', pages: [1, 15] },
  { id: 'stage', template: 'Carnet', pages: [1, 7, 14] },
  { id: 'cv', template: 'Sève', pages: [1] },
  { id: 'lettre', template: 'Sève — lettre', pages: [1] },
  { id: 'article', template: 'Article scientifique', pages: [1, 2] },
  { id: 'presentation', template: 'Présentation de soutenance', pages: [1, 4, 9] },
] as const;

type TypeId = (typeof TYPES)[number]['id'];

/**
 * The gallery of the home page in the language of the page: the real questions of each wizard
 * with the fictional answers of the compiled pages of public/home/docs. A type whose template is
 * not in the gallery is left out (only documents with a real template are shown).
 */
export async function docGalleryProps(
  locale: Locale,
  gallery: TemplateSummary[] | null,
): Promise<{ docs: GalleryDoc[]; labels: DocGalleryLabels }> {
  const t = await getTranslations({ locale, namespace: 'Landing.gallery' });
  const fields = await getTranslations({ locale, namespace: 'Templates.fields' });
  const templates = await getTranslations({ locale, namespace: 'Templates' });
  const wizard = await getTranslations({ locale, namespace: 'CvWizard' });
  const fr = locale === 'fr';
  const screens = await demoScreens(locale);

  const answers: Record<Exclude<TypeId, 'cv' | 'lettre'>, { label: string; value: string }[]> = {
    memoire: [
      {
        label: fields('title'),
        value: fr
          ? 'Gestion des eaux pluviales en milieu urbain'
          : 'Stormwater management in urban areas',
      },
      { label: fields('author'), value: 'Alex Démo' },
    ],
    these: [
      {
        label: fields('title'),
        value: fr
          ? "Réseaux sociaux et insertion professionnelle des jeunes dans une ville secondaire d'Afrique de l'Ouest"
          : 'Social networks and youth employment in a West African secondary town',
      },
      { label: fields('author'), value: 'Alex Démo' },
    ],
    stage: [
      { label: fields('author'), value: 'Alex Démo' },
      {
        label: fields('company'),
        value: fr
          ? "District sanitaire d'une région du centre"
          : 'Health district of a central region',
      },
    ],
    article: [
      {
        label: fields('title'),
        value: fr
          ? 'Prévision à court terme de la production photovoltaïque en climat sahélien par apprentissage automatique'
          : 'Short-term forecasting of photovoltaic output in a Sahelian climate with machine learning',
      },
      { label: fields('author'), value: 'Alex Démo' },
    ],
    presentation: [
      {
        label: fields('title'),
        value: fr
          ? "Modélisation pluie-débit et gestion de l'eau d'un bassin sahélien"
          : 'Rainfall-runoff modelling and water management in a Sahelian catchment',
      },
      { label: fields('author'), value: 'Alex Démo' },
    ],
  };

  // The CV and the letter go through a few screens of their step-by-step wizard; the other
  // documents have one form, then what the template prepares.
  const screensOf = (id: TypeId): DemoScreen[] => {
    if (id === 'cv') return [screens.cv[1]!, screens.cv[3]!, screens.cv[4]!];
    if (id === 'lettre') return [screens.letter[1]!, screens.letter[2]!, screens.letter[3]!];
    return [
      {
        name: templates('wizard.fields'),
        fields: answers[id],
        create: templates('wizard.submit'),
      },
    ];
  };

  const docs = TYPES.flatMap(({ id, template, pages }) => {
    const found = gallery?.find((item) => item.name === template);
    if (gallery && !found) return [];
    return [
      {
        id,
        label: t(`types.${id}.label`),
        template,
        href: getPathname({ href: found ? `/templates/${found.id}` : '/templates', locale }),
        screens: screensOf(id),
        parts: t.raw(`types.${id}.parts`) as string[],
        pages: pages.map((page) => `/home/docs/${id}-${locale}-${page}`),
        landscape: id === 'presentation',
        steps: t.raw(`types.${id}.steps`) as [string, string, string],
      },
    ];
  });

  return {
    docs,
    labels: {
      list: t('list'),
      use: t('use'),
      preview: t.raw('preview') as string,
      nav: { previous: wizard('nav.previous'), next: wizard('nav.next') },
    },
  };
}
