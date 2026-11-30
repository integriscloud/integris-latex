import { LegalDocument, LegalFacts, type LegalSection } from '@integris/ui';
import type { Metadata } from 'next';
import type { Locale } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { fetchLegalInfo } from '../../lib/legal-info';
import { PublicFooter } from '../PublicFooter';
import { PublicHeader } from '../PublicHeader';

/** The three legal pages (docs/spec.md, "décisions étape 15"), working versions in the beta. */
export type LegalKey = 'terms' | 'privacy' | 'legal';

interface LegalPageProps {
  params: Promise<{ locale: Locale }>;
}

/** Builds one legal page: header, working-version notice, sections and footer. */
export function legalPage(key: LegalKey) {
  async function generateMetadata({ params }: LegalPageProps): Promise<Metadata> {
    const { locale } = await params;
    const t = await getTranslations({ locale, namespace: 'Legal' });
    // Not indexed while it is a working version.
    return { title: t(`${key}.title`), robots: { index: false } };
  }

  async function Page({ params }: LegalPageProps) {
    const { locale } = await params;
    setRequestLocale(locale);
    const t = await getTranslations('Legal');
    const sections = t.raw(`${key}.sections`) as LegalSection[];
    return (
      <>
        <PublicHeader locale={locale} path={`/${key}`} />
        <main>
          <LegalDocument
            title={t(`${key}.title`)}
            version={t('version')}
            draft={{ title: t('draftTitle'), text: t('draftText') }}
            sections={sections}
          >
            {key === 'legal' && <CompanyFacts />}
          </LegalDocument>
        </main>
        <PublicFooter locale={locale} />
      </>
    );
  }

  return { generateMetadata, Page };
}

/** Publisher of the service, from the configuration of the receipts ("à compléter" if missing). */
async function CompanyFacts() {
  const t = await getTranslations('Legal.legal');
  const info = await fetchLegalInfo();
  const value = (text: string | null | undefined) => text ?? t('toComplete');
  return (
    <LegalFacts
      items={[
        { label: t('companyName'), value: value(info?.companyName) },
        { label: t('rccm'), value: value(info?.rccm) },
        { label: t('ifu'), value: value(info?.ifu) },
        { label: t('address'), value: value(info?.address) },
        { label: t('email'), value: value(info?.email) },
      ]}
    />
  );
}
