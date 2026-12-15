import type { PublicPlan } from '@integris/shared';
import { getTranslations } from 'next-intl/server';
import { siteOrigin } from '../../lib/site-origin';

/**
 * Structured data of the home page (schema.org SoftwareApplication): the product, its languages
 * and its plans with their real monthly prices (Plan table). No rating nor review.
 */
export async function HomeJsonLd({
  locale,
  plans,
}: {
  locale: string;
  plans: PublicPlan[] | null;
}) {
  const t = await getTranslations('Landing');
  const origin = await siteOrigin();
  const data = {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: 'Integris LaTeX',
    url: `${origin}/${locale}`,
    description: t('metaDescription'),
    applicationCategory: 'EducationalApplication',
    applicationSubCategory: t('jsonLd.category'),
    operatingSystem: 'Web',
    inLanguage: ['fr', 'en'],
    image: `${origin}/og/home-${locale}.png`,
    publisher: { '@type': 'Organization', name: 'Integris Cloud' },
    ...(plans && plans.length > 0
      ? {
          offers: plans.map((plan) => ({
            '@type': 'Offer',
            name: locale === 'fr' ? plan.nameFr : plan.nameEn,
            price: plan.priceMonthlyXof,
            priceCurrency: 'XOF',
          })),
        }
      : {}),
  };
  return (
    <script
      type="application/ld+json"
      // `<` escaped: a text of the data can never close the script element.
      dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, '\\u003c') }}
    />
  );
}
