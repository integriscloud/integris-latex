import type { Locale } from 'next-intl';
import { getTranslations } from 'next-intl/server';
import type { CvLetterPart } from './CvLetterDemo';
import { demoScreens } from './hero-demo-data';

/**
 * The CV and the cover letter of the section, in the language of the page: screens of their
 * step-by-step wizards (real labels, the fictional answers of demo-data.ts) and the pages
 * compiled from the same data (public/home/docs).
 */
export async function cvLetterProps(locale: Locale): Promise<{
  parts: [CvLetterPart, CvLetterPart];
  label: string;
  nav: { previous: string; next: string };
}> {
  const t = await getTranslations({ locale, namespace: 'Landing.cvLetter' });
  const cv = await getTranslations({ locale, namespace: 'CvWizard' });
  const screens = await demoScreens(locale);
  return {
    label: t('label'),
    nav: { previous: cv('nav.previous'), next: cv('nav.next') },
    parts: [
      {
        tab: t('tabs.cv'),
        template: 'Sève',
        screens: [screens.cv[0]!, screens.cv[3]!, screens.cv[4]!],
        page: `/home/docs/cv-${locale}-1`,
      },
      {
        tab: t('tabs.letter'),
        template: 'Sève — lettre',
        screens: [screens.letter[1]!, screens.letter[3]!],
        page: `/home/docs/lettre-${locale}-1`,
      },
    ],
  };
}
