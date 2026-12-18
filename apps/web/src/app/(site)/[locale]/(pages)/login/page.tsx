import { AuthHeading } from '@integris/ui';
import type { Locale } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import {
  ApiUnavailable,
  AuthScreen,
  authMetadata,
} from '../../../../../components/auth/AuthChrome';
import { LoginForm } from '../../../../../components/auth/LoginForm';
import { redirect } from '../../../../../i18n/navigation';
import { fetchAuthConfig } from '../../../../../lib/auth-config';
import { getMe, homePath } from '../../../../../lib/session';

interface PageProps {
  params: Promise<{ locale: Locale }>;
}

export async function generateMetadata({ params }: PageProps) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'Auth.login' });
  return authMetadata(t('metaTitle'));
}

export default async function LoginPage({ params }: PageProps) {
  const { locale } = await params;
  setRequestLocale(locale);
  const me = await getMe();
  if (me) redirect({ href: homePath(me), locale });

  const t = await getTranslations('Auth');
  const config = await fetchAuthConfig();

  return (
    <AuthScreen locale={locale} path="/login">
      <AuthHeading title={t('login.title')} subtitle={t('login.subtitle')} />
      {config ? <LoginForm config={config} locale={locale} /> : <ApiUnavailable />}
    </AuthScreen>
  );
}
