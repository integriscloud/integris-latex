import { Container, Notice, PageHeader } from '@integris/ui';
import type { Metadata } from 'next';
import type { Locale } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { PublicFooter } from '../../../../../components/PublicFooter';
import { PublicHeader } from '../../../../../components/PublicHeader';
import styles from '../../../../../components/templates/templates.module.css';
import { TemplateGallery } from '../../../../../components/templates/TemplateGallery';
import { getPathname } from '../../../../../i18n/navigation';
import { fetchGallery } from '../../../../../lib/gallery';

interface PageProps {
  params: Promise<{ locale: Locale }>;
  searchParams: Promise<{ group?: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'Templates' });
  return { title: t('public.metaTitle'), description: t('public.intro') };
}

/** Public gallery, without an account (screen without mockup). */
export default async function PublicTemplatesPage({ params, searchParams }: PageProps) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('Templates');
  const templates = await fetchGallery();

  return (
    <>
      <PublicHeader locale={locale} path="/templates" />
      <main className={styles.publicPage}>
        <Container>
          <div className={styles.gallery}>
            <PageHeader title={t('public.title')} subtitle={t('public.intro')} />
            {templates ? (
              <TemplateGallery
                templates={templates}
                basePath={getPathname({ href: '/templates', locale })}
                initialGroup={(await searchParams).group}
              />
            ) : (
              <Notice>{t('gallery.empty')}</Notice>
            )}
          </div>
        </Container>
      </main>
      <PublicFooter locale={locale} />
    </>
  );
}
