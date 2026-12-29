import { WELCOME_OFFER_DAYS } from '@integris/shared';
import { Alert, AuthOffer, AuthSplitLayout, LanguageSwitcher, Logo } from '@integris/ui';
import { FileText, GraduationCap, Users } from 'lucide-react';
import type { Metadata } from 'next';
import type { Locale } from 'next-intl';
import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { getPathname } from '../../i18n/navigation';
import { routing } from '../../i18n/routing';
import { demoScreens } from '../home/hero-demo-data';
import { AuthDemo } from './AuthDemo';

/** Product logo linking to the home page; `inverted` for the dark column. */
export async function AuthBrand({ locale, inverted }: { locale: Locale; inverted?: boolean }) {
  const t = await getTranslations('Common');
  return (
    <Logo name={t('productName')} href={getPathname({ href: '/', locale })} inverted={inverted} />
  );
}

/** Language switcher that stays on the current page. */
export async function AuthLanguages({ locale, path }: { locale: Locale; path: string }) {
  const t = await getTranslations('Common');
  return (
    <LanguageSwitcher
      label={t('languageSwitcher')}
      current={locale}
      options={routing.locales.map((code) => ({
        locale: code,
        label: code.toUpperCase(),
        name: t(`languages.${code}`),
        href: getPathname({ href: path, locale: code }),
      }))}
    />
  );
}

/** Shown when the API cannot be reached (configuration of the forms unavailable). */
export async function ApiUnavailable() {
  const t = await getTranslations('Auth.errors');
  return <Alert tone="error">{t('network')}</Alert>;
}

/** Metadata of an account page: these pages are never indexed. */
export function authMetadata(title: string): Metadata {
  return { title, robots: { index: false, follow: false } };
}

/**
 * Sign-in and sign-up screens: the form, and the green panel (title, the strengths in turn, the
 * welcome offer when it is given or else the Standard trial, the short demonstration of the wizards); on phones and
 * tablets, the compact band above the form.
 */
export async function AuthScreen({
  locale,
  path,
  welcomeOffer = false,
  trialDays = null,
  children,
}: {
  locale: Locale;
  path: '/login' | '/signup';
  welcomeOffer?: boolean;
  /** Out of the closed beta: days of the Standard trial, announced in place of the offer. */
  trialDays?: number | null;
  children: ReactNode;
}) {
  const t = await getTranslations({ locale, namespace: 'Auth.brandAside' });
  const landing = await getTranslations({ locale, namespace: 'Landing' });
  const cv = await getTranslations({ locale, namespace: 'CvWizard' });
  const screens = await demoScreens(locale);
  const short = <T extends { short?: boolean }>(list: readonly T[]) =>
    list.filter((screen) => screen.short);
  return (
    <AuthSplitLayout
      brand={<AuthBrand locale={locale} inverted />}
      title={t('title')}
      text={t('text')}
      features={[
        { icon: FileText, title: t('students.title'), text: t('students.text') },
        { icon: Users, title: t('teachers.title'), text: t('teachers.text') },
        {
          icon: GraduationCap,
          title: t('institutions.title'),
          text: t('institutions.text'),
        },
      ]}
      featureLabel={(index, total) => t('featureLabel', { index, total })}
      offer={
        welcomeOffer ? (
          <AuthOffer>{landing('pricing.welcome', { days: WELCOME_OFFER_DAYS })}</AuthOffer>
        ) : trialDays ? (
          <AuthOffer>{t('trial', { days: trialDays })}</AuthOffer>
        ) : undefined
      }
      showcase={
        <AuthDemo
          label={t('demoLabel')}
          previous={cv('nav.previous')}
          next={cv('nav.next')}
          docs={[
            { name: 'Sève', screens: short(screens.cv), page: `/home/docs/cv-${locale}-1` },
            {
              name: 'Sève — lettre',
              screens: short(screens.letter),
              page: `/home/docs/lettre-${locale}-1`,
            },
          ]}
        />
      }
      tools={<AuthLanguages locale={locale} path={path} />}
    >
      {children}
    </AuthSplitLayout>
  );
}
