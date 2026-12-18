import { isTemplateCategory } from '@integris/shared';
import { Badge, ButtonLink, Container, PageHeader, Panel } from '@integris/ui';
import { ArrowLeft } from 'lucide-react';
import type { Metadata } from 'next';
import type { Locale } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { PublicFooter } from '../../../../../../components/PublicFooter';
import { PublicHeader } from '../../../../../../components/PublicHeader';
import appStyles from '../../../../../../components/app/app.module.css';
import { previewOf } from '../../../../../../components/templates/template-display';
import { TemplatePages } from '../../../../../../components/templates/TemplatePages';
import styles from '../../../../../../components/templates/templates.module.css';
import { getPathname } from '../../../../../../i18n/navigation';
import { fetchGalleryTemplate } from '../../../../../../lib/gallery';

interface PageProps {
  params: Promise<{ locale: Locale; id: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { locale, id } = await params;
  const template = await fetchGalleryTemplate(id);
  const t = await getTranslations({ locale, namespace: 'Templates' });
  return {
    title: template?.name ?? t('public.metaTitle'),
    description: template?.description ?? t('public.intro'),
  };
}

/**
 * A public template: its first page and the way to use it. Signing up or in keeps the template
 * in the fragment (`#template=<id>`) and opens its wizard afterwards (screen without mockup).
 */
export default async function PublicTemplatePage({ params }: PageProps) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const template = await fetchGalleryTemplate(id);
  if (!template) notFound();
  const t = await getTranslations('Templates');
  const category = isTemplateCategory(template.category)
    ? t(`categories.${template.category}`)
    : template.category;
  const fragment = `#template=${encodeURIComponent(template.id)}`;

  return (
    <>
      <PublicHeader locale={locale} path={`/templates/${id}`} />
      <main className={styles.publicPage}>
        <Container>
          <div className={styles.gallery}>
            <PageHeader
              back={
                <a className={appStyles.back} href={getPathname({ href: '/templates', locale })}>
                  <ArrowLeft size={16} strokeWidth={1.75} aria-hidden="true" />
                  {t('public.back')}
                </a>
              }
              title={template.name}
              subtitle={template.description ?? category}
            />
            <div className={styles.detail}>
              <div className={styles.detailPreview}>
                <TemplatePages name={template.name} images={previewOf(template, locale)} />
                <div className={styles.meta}>
                  <Badge tone="neutral">{category}</Badge>
                </div>
                <p className={styles.muted}>
                  {t('wizard.languages', {
                    languages: template.languages.map((item) => t(`languages.${item}`)).join(', '),
                  })}
                </p>
              </div>
              <Panel title={t('public.useTitle')}>
                <div className={styles.form}>
                  <p className={styles.lead}>{t('public.useText')}</p>
                  <div className={styles.actions}>
                    <ButtonLink
                      href={`${getPathname({ href: '/signup', locale })}${fragment}`}
                      arrow
                    >
                      {t('public.signup')}
                    </ButtonLink>
                    <ButtonLink
                      href={`${getPathname({ href: '/login', locale })}${fragment}`}
                      variant="secondary"
                    >
                      {t('public.login')}
                    </ButtonLink>
                  </div>
                </div>
              </Panel>
            </div>
          </div>
        </Container>
      </main>
      <PublicFooter locale={locale} />
    </>
  );
}
