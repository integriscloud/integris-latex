import { type LegalInfo, legalIsProvisional } from '@integris/shared';
import { LegalDocument, LegalFacts, type LegalSection } from '@integris/ui';
import type { Metadata } from 'next';
import type { Locale } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { fetchLegalInfo } from '../../lib/legal-info';
import { PublicFooter } from '../PublicFooter';
import { PublicHeader } from '../PublicHeader';

/** The legal pages (docs/spec.md, "décisions étape 15" and of 2 December 2026). */
export type LegalKey = 'terms' | 'privacy' | 'legal' | 'cookies';

interface LegalPageProps {
  params: Promise<{ locale: Locale }>;
}

/** Placeholders of the texts ({company}…) and the configuration value each one shows. */
const PLACEHOLDERS = {
  company: 'companyName',
  address: 'address',
  email: 'email',
  director: 'publicationDirector',
  privacyContact: 'privacyContact',
  hosting: 'hostingProvider',
  retentionAccounts: 'retentionAccounts',
  retentionLogs: 'retentionLogs',
  retentionBilling: 'retentionBilling',
  cil: 'cilDeclaration',
} as const satisfies Record<string, keyof LegalInfo>;
type Placeholder = keyof typeof PLACEHOLDERS;

/** Builds one legal page: header, provisional notice while a value is missing, sections, footer. */
export function legalPage(key: LegalKey) {
  async function generateMetadata({ params }: LegalPageProps): Promise<Metadata> {
    const { locale } = await params;
    const t = await getTranslations({ locale, namespace: 'Legal' });
    // Not indexed while it is provisional.
    const info = await fetchLegalInfo();
    return { title: t(`${key}.title`), robots: { index: !legalIsProvisional(info) } };
  }

  async function Page({ params }: LegalPageProps) {
    const { locale } = await params;
    setRequestLocale(locale);
    const t = await getTranslations('Legal');
    const info = await fetchLegalInfo();
    // Every {placeholder} gets its configured value, or a visible "à compléter" marker.
    const fill = (text: string) =>
      text.replace(/\{(\w+)\}/g, (whole, name: string) => {
        if (!(name in PLACEHOLDERS)) return whole;
        const value = info?.[PLACEHOLDERS[name as Placeholder]];
        return value ?? t('toComplete', { label: t(`labels.${name as Placeholder}`) });
      });
    const sections = (t.raw(`${key}.sections`) as LegalSection[]).map((section) => ({
      title: fill(section.title),
      paragraphs: section.paragraphs.map(fill),
    }));
    return (
      <>
        <PublicHeader locale={locale} path={`/${key}`} />
        <main>
          <LegalDocument
            title={t(`${key}.title`)}
            version={t('version')}
            draft={
              legalIsProvisional(info)
                ? { title: t('draftTitle'), text: t('draftText') }
                : undefined
            }
            sections={sections}
          >
            {key === 'legal' && <CompanyFacts info={info} />}
          </LegalDocument>
        </main>
        <PublicFooter locale={locale} />
      </>
    );
  }

  return { generateMetadata, Page };
}

/** Publisher of the service, from the configuration; RCCM and IFU only when they are set. */
async function CompanyFacts({ info }: { info: LegalInfo | null }) {
  const t = await getTranslations('Legal');
  const value = (text: string | null | undefined, label: Placeholder) =>
    text ?? t('toComplete', { label: t(`labels.${label}`) });
  return (
    <LegalFacts
      items={[
        { label: t('facts.company'), value: value(info?.companyName, 'company') },
        { label: t('facts.address'), value: value(info?.address, 'address') },
        { label: t('facts.email'), value: value(info?.email, 'email') },
        ...(info?.rccm ? [{ label: t('facts.rccm'), value: info.rccm }] : []),
        ...(info?.ifu ? [{ label: t('facts.ifu'), value: info.ifu }] : []),
        { label: t('facts.director'), value: value(info?.publicationDirector, 'director') },
        { label: t('facts.hosting'), value: value(info?.hostingProvider, 'hosting') },
      ]}
    />
  );
}
