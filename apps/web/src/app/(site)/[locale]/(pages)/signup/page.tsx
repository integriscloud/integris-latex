import type { Locale } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import {
  ApiUnavailable,
  AuthScreen,
  authMetadata,
} from '../../../../../components/auth/AuthChrome';
import { SignupForm } from '../../../../../components/auth/SignupForm';
import { redirect } from '../../../../../i18n/navigation';
import { fetchAuthConfig } from '../../../../../lib/auth-config';
import { trialDaysShown, welcomeOfferShown } from '../../../../../lib/landing';
import { fetchPublicPlans } from '../../../../../lib/plans';
import { getMe, homePath } from '../../../../../lib/session';

interface PageProps {
  params: Promise<{ locale: Locale }>;
}

export async function generateMetadata({ params }: PageProps) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'Auth.signup' });
  return authMetadata(t('metaTitle'));
}

export default async function SignupPage({ params }: PageProps) {
  const { locale } = await params;
  setRequestLocale(locale);
  const me = await getMe();
  if (me) redirect({ href: homePath(me), locale });

  const [config, plans] = await Promise.all([fetchAuthConfig(), fetchPublicPlans()]);
  // In closed beta, an account created with an invitation code gets the welcome offer; otherwise
  // the Standard trial is announced, with the length of the plan.
  const welcome = welcomeOfferShown(config?.betaMode ?? null, plans);
  const trialDays = trialDaysShown(config?.betaMode ?? null, plans);

  return (
    <AuthScreen locale={locale} path="/signup" welcomeOffer={welcome} trialDays={trialDays}>
      {config ? (
        <SignupForm config={config} locale={locale} trialDays={trialDays} />
      ) : (
        <ApiUnavailable />
      )}
    </AuthScreen>
  );
}
