import { ButtonLink } from '@integris/ui';
import { getLocale, getTranslations } from 'next-intl/server';
import { StatusScreen } from '../../../components/root/StatusScreen';
import { getPathname } from '../../../i18n/navigation';
import { getMe, homePath } from '../../../lib/session';

export async function generateMetadata() {
  const t = await getTranslations('StatusPages');
  return { title: t('notFoundMeta'), robots: { index: false, follow: false } };
}

/** "Page introuvable": back to the projects when signed in, else the home page; the templates. */
export default async function NotFound() {
  const locale = await getLocale();
  const t = await getTranslations('StatusPages');
  const common = await getTranslations('Common');
  const me = await getMe().catch(() => null);
  const home = getPathname({ href: '/', locale });
  return (
    <StatusScreen
      productName={common('productName')}
      home={home}
      code="404"
      title={t('notFoundTitle')}
      text={t('notFoundText')}
      actions={
        <>
          <ButtonLink
            href={me ? getPathname({ href: homePath(me), locale }) : home}
            size="large"
            arrow
          >
            {me ? t('projects') : t('home')}
          </ButtonLink>
          <ButtonLink
            href={getPathname({ href: me ? '/app/templates' : '/templates', locale })}
            size="large"
            variant="secondary"
          >
            {t('templates')}
          </ButtonLink>
        </>
      }
    />
  );
}
