import type { Locale } from 'next-intl';
import { getTranslations } from 'next-intl/server';
import type { CvLetterPart } from './CvLetterDemo';

/**
 * The CV and the cover letter of the section, in the language of the page: the real questions
 * of their wizards and the fictional answers of their compiled pages (public/home/docs).
 */
export async function cvLetterProps(locale: Locale): Promise<{
  parts: [CvLetterPart, CvLetterPart];
  label: string;
  photoLabel: string;
}> {
  const t = await getTranslations({ locale, namespace: 'Landing.cvLetter' });
  const cv = await getTranslations({ locale, namespace: 'CvWizard' });
  const letter = await getTranslations({ locale, namespace: 'Templates.letter.fields' });
  const fr = locale === 'fr';
  const position = fr ? 'Gestionnaire de projets de développement' : 'Development project manager';
  return {
    label: t('label'),
    photoLabel: cv('style.photoLegend'),
    parts: [
      {
        tab: t('tabs.cv'),
        template: 'Sève',
        fields: [
          { label: cv('fields.author'), value: 'Alex DÉMO' },
          { label: cv('fields.jobTitle'), value: position },
          {
            label: cv('fields.email'),
            value: fr ? 'alex.demo@exemple.com' : 'alex.demo@example.com',
          },
        ],
        photo: '/home/docs/photo-96.webp',
        page: `/home/docs/cv-${locale}-1`,
      },
      {
        tab: t('tabs.letter'),
        template: 'Sève — lettre',
        fields: [
          {
            label: letter('company'),
            value: fr ? "Organisation Exemple pour l'eau" : 'Example Water Organisation',
          },
          {
            label: letter('recipient'),
            value: fr ? 'Madame la Directrice des ressources humaines' : 'Human Resources Director',
          },
          { label: letter('jobTitle'), value: position },
          {
            label: letter('summary'),
            value: fr
              ? "Titulaire d'un master en gestion de projets et riche de deux stages dans des organisations de développement…"
              : 'With a master’s degree in project management and two internships in development organisations…',
          },
        ],
        page: `/home/docs/lettre-${locale}-1`,
      },
    ],
  };
}
