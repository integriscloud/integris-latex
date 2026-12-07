import { ButtonLink, LanguageSwitcher, Logo, SiteHeader } from '@integris/ui';
import type { Locale } from 'next-intl';
import { getTranslations } from 'next-intl/server';
import { getPathname } from '../i18n/navigation';
import { routing } from '../i18n/routing';
import { getMe, homePath } from '../lib/session';
import { LogoutButton } from './auth/LogoutButton';

interface PublicHeaderProps {
  locale: Locale;
  /** Path of the current page, so the language switcher stays on it. */
  path: string;
}

/**
 * Header of the public pages: logo, anchors of the home page, language, and log in and sign up,
 * or, signed in, "My projects" and log out.
 */
export async function PublicHeader({ locale, path }: PublicHeaderProps) {
  const t = await getTranslations('Common');
  const home = getPathname({ href: '/', locale });
  // A session the API cannot confirm (expired, API down) shows the signed-out header.
  const me = await getMe().catch(() => null);

  const languages = routing.locales.map((code) => ({
    locale: code,
    label: code.toUpperCase(),
    name: t(`languages.${code}`),
    href: getPathname({ href: path, locale: code }),
  }));

  return (
    <SiteHeader
      brand={<Logo name={t('productName')} href={home} />}
      navLabel={t('nav.label')}
      menuLabel={t('nav.menu')}
      links={[
        { href: `${home}#features`, label: t('nav.features') },
        { href: getPathname({ href: '/templates', locale }), label: t('nav.templates') },
        { href: `${home}#supervision`, label: t('nav.supervision') },
        { href: `${home}#pricing`, label: t('nav.pricing') },
        { href: `${home}#faq`, label: t('nav.faq') },
      ]}
      secondaryActions={
        <>
          <LanguageSwitcher label={t('languageSwitcher')} current={locale} options={languages} />
          {me ? (
            <LogoutButton variant="secondary" stay />
          ) : (
            <ButtonLink href={getPathname({ href: '/login', locale })} variant="secondary">
              {t('nav.login')}
            </ButtonLink>
          )}
        </>
      }
      actions={
        me ? (
          <ButtonLink href={getPathname({ href: homePath(me), locale })}>
            {t('nav.myProjects')}
          </ButtonLink>
        ) : (
          <ButtonLink href={getPathname({ href: '/signup', locale })}>{t('nav.signup')}</ButtonLink>
        )
      }
    />
  );
}
