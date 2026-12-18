import { templateListSchema } from '@integris/shared';
import { PageHeader } from '@integris/ui';
import type { Locale } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { AppFrame } from '../../../../../../components/app/AppFrame';
import { authMetadata } from '../../../../../../components/auth/AuthChrome';
import { TemplateGallery } from '../../../../../../components/templates/TemplateGallery';
import { getPathname, redirect } from '../../../../../../i18n/navigation';
import { serverGet } from '../../../../../../lib/server-api';
import { requireMe } from '../../../../../../lib/session';

interface PageProps {
  params: Promise<{ locale: Locale }>;
  searchParams: Promise<{ group?: string }>;
}

export async function generateMetadata({ params }: PageProps) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'Templates' });
  return authMetadata(t('gallery.metaTitle'));
}

/** Gallery of the templates a user may start from (screen without mockup). */
export default async function TemplatesPage({ params, searchParams }: PageProps) {
  const { locale } = await params;
  setRequestLocale(locale);
  const me = await requireMe(locale);
  if (!me.currentSpaceId) return redirect({ href: '/spaces', locale });
  const templates = await serverGet('templates', templateListSchema);
  if (!templates) return redirect({ href: '/login', locale });
  const t = await getTranslations('Templates');

  return (
    <AppFrame me={me} locale={locale} section="templates" path="/app/templates">
      <PageHeader title={t('gallery.title')} subtitle={t('gallery.subtitle')} />
      <TemplateGallery
        templates={templates}
        basePath={getPathname({ href: '/app/templates', locale })}
        newProjectHref={getPathname({ href: '/app/new', locale })}
        initialGroup={(await searchParams).group}
      />
    </AppFrame>
  );
}
