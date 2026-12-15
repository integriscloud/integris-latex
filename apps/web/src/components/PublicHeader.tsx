import { ButtonLink, LanguageSwitcher, Logo, SiteHeader } from '@integris/ui';
import type { Locale } from 'next-intl';
import { getTranslations } from 'next-intl/server';
import { getPathname } from '../i18n/navigation';
import { routing } from '../i18n/routing';
import { fetchAuthConfig } from '../lib/auth-config';
import { landingAction } from '../lib/landing';
import { getMe, homePath } from '../lib/session';
import { LogoutButton } from './auth/LogoutButton';

interface PublicHeaderProps {
  locale: Locale;
  /** Path of the current page, so the language switcher stays on it. */
  path: string;
}

/**
 * Header of the public pages, sticky: logo, anchors of the home page, language, log in and the
 * main button (closed beta: "Demander un accès"; otherwise "Commencer gratuitement"), or, signed
 * in, "My projects" and log out.
 */
export async function PublicHeader({ locale, path }: PublicHeaderProps) {
  const t = await getTranslations('Common');
  const tl = await getTranslations('Landing');
  const home = getPathname({ href: '/', locale });
  // A session the API cannot confirm (expired, API down) shows the signed-out header.
  const [me, config] = await Promise.all([getMe().catch(() => null), fetchAuthConfig()]);
  const action = landingAction(config?.betaMode ?? null, me !== null);

  const languages = routing.locales.map((code) => ({
    locale: code,
    label: code.toUpperCase(),
    name: t(`languages.${code}`),
    href: getPathname({ href: path, locale: code }),
  }));

  return (
    <SiteHeader
      sticky
      brand={<Logo name={t('productName')} href={home} />}
      navLabel={t('nav.label')}
      menuLabel={t('nav.menu')}
      links={[
        { href: `${home}#features`, label: tl('nav.features') },
        { href: `${home}#how`, label: tl('nav.how') },
        { href: `${home}#pricing`, label: tl('nav.pricing') },
        { href: `${home}#faq`, label: tl('nav.faq') },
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
        ) : action === 'requestAccess' ? (
          <ButtonLink href={getPathname({ href: '/waitlist', locale })}>
            {tl('actions.requestAccess')}
          </ButtonLink>
        ) : (
          <ButtonLink href={getPathname({ href: '/signup', locale })}>
            {tl('actions.start')}
          </ButtonLink>
        )
      }
    />
  );
}
