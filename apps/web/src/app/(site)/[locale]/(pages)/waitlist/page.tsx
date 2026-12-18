import { AuthPageLayout } from '@integris/ui';
import type { Locale } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import {
  ApiUnavailable,
  AuthBrand,
  AuthLanguages,
  authMetadata,
} from '../../../../../components/auth/AuthChrome';
import { WaitlistForm } from '../../../../../components/auth/WaitlistForm';
import { Link, redirect } from '../../../../../i18n/navigation';
import { fetchAuthConfig } from '../../../../../lib/auth-config';
import { getMe, homePath } from '../../../../../lib/session';

interface PageProps {
  params: Promise<{ locale: Locale }>;
}

export async function generateMetadata({ params }: PageProps) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'Waitlist' });
  return authMetadata(t('metaTitle'));
}

/** "Demander un accès" (closed beta waiting list; screen without mockup). */
export default async function WaitlistPage({ params }: PageProps) {
  const { locale } = await params;
  setRequestLocale(locale);
  const me = await getMe();
  if (me) redirect({ href: homePath(me), locale });

  const t = await getTranslations('Waitlist');
  const config = await fetchAuthConfig();
  const brand = <AuthBrand locale={locale} />;
  const barEnd = (
    <>
      <AuthLanguages locale={locale} path="/waitlist" />
      <span>
        {t('haveCode')} <Link href="/signup">{t('signup')}</Link>
      </span>
    </>
  );

  if (!config) {
    return (
      <AuthPageLayout brand={brand} barEnd={barEnd} narrow>
        <ApiUnavailable />
      </AuthPageLayout>
    );
  }
  return <WaitlistForm config={config} locale={locale} brand={brand} barEnd={barEnd} />;
}
