import { Logo, SiteFooter } from '@integris/ui';
import type { Locale } from 'next-intl';
import { getTranslations } from 'next-intl/server';
import { getPathname } from '../i18n/navigation';
import { fetchLegalInfo } from '../lib/legal-info';

export async function PublicFooter({ locale }: { locale: Locale }) {
  const t = await getTranslations('Common');
  const tl = await getTranslations('Landing');
  const home = getPathname({ href: '/', locale });
  const page = (href: string) => getPathname({ href, locale });
  // The contact address of Integris Cloud comes from the server configuration (legal notice).
  const email = (await fetchLegalInfo())?.email ?? null;

  return (
    <SiteFooter
      brand={<Logo name={t('productName')} href={home} />}
      tagline={t('footer.tagline')}
      columns={[
        {
          title: t('footer.product'),
          links: [
            { href: `${home}#features`, label: tl('nav.features') },
            { href: `${home}#how`, label: tl('nav.how') },
            { href: page('/templates'), label: t('nav.templates') },
            { href: `${home}#supervision`, label: t('nav.supervision') },
            { href: `${home}#pricing`, label: tl('nav.pricing') },
            { href: `${home}#faq`, label: tl('nav.faq') },
          ],
        },
        {
          title: t('footer.account'),
          links: [
            { href: page('/login'), label: t('nav.login') },
            { href: page('/signup'), label: t('nav.signup') },
          ],
        },
        {
          title: t('footer.legal'),
          links: [
            { href: page('/terms'), label: t('footer.terms') },
            { href: page('/privacy'), label: t('footer.privacy') },
            { href: page('/legal'), label: t('footer.legalNotice') },
            { href: page('/cookies'), label: t('footer.cookies') },
            ...(email ? [{ href: `mailto:${email}`, label: tl('footer.contact', { email }) }] : []),
          ],
        },
      ]}
      legal={t('footer.copyright', { year: new Date().getFullYear() })}
    />
  );
}
