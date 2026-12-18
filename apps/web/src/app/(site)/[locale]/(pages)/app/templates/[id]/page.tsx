import {
  projectLimitsSchema,
  projectListSchema,
  isTemplateCategory,
  profilesFor,
  templateDraftResponseSchema,
  templateSummarySchema,
} from '@integris/shared';
import { Badge, PageHeader } from '@integris/ui';
import { ArrowLeft, BadgeCheck } from 'lucide-react';
import type { Locale } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { AppFrame } from '../../../../../../../components/app/AppFrame';
import appStyles from '../../../../../../../components/app/app.module.css';
import { UsageBanner } from '../../../../../../../components/app/UsageBanner';
import { authMetadata } from '../../../../../../../components/auth/AuthChrome';
import { previewOf } from '../../../../../../../components/templates/template-display';
import { TemplatePages } from '../../../../../../../components/templates/TemplatePages';
import styles from '../../../../../../../components/templates/templates.module.css';
import { TemplateWizard } from '../../../../../../../components/templates/TemplateWizard';
import { CvWizard } from '../../../../../../../components/templates/cv-wizard/CvWizard';
import { LetterWizard } from '../../../../../../../components/templates/letter-wizard/LetterWizard';
import { getPathname, redirect } from '../../../../../../../i18n/navigation';
import { serverGet } from '../../../../../../../lib/server-api';
import { atProjectLimit } from '../../../../../../../lib/usage';
import { requireMe } from '../../../../../../../lib/session';

interface PageProps {
  params: Promise<{ locale: Locale; id: string }>;
  searchParams: Promise<{ profil?: string | string[] }>;
}

export async function generateMetadata({ params }: PageProps) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'Templates' });
  return authMetadata(t('wizard.metaTitle'));
}

/**
 * A template and its start wizard (screen without mockup). `?profil=<id>` preselects one of the
 * institution profiles of the template's type (a direct link per template and per profile).
 */
export default async function TemplateWizardPage({ params, searchParams }: PageProps) {
  const { locale, id } = await params;
  const { profil } = await searchParams;
  setRequestLocale(locale);
  const me = await requireMe(locale);
  if (!me.currentSpaceId) return redirect({ href: '/spaces', locale });
  const [template, list, limits] = await Promise.all([
    serverGet(`templates/${encodeURIComponent(id)}`, templateSummarySchema),
    serverGet('projects', projectListSchema),
    serverGet('projects/limits', projectLimitsSchema),
  ]);
  if (!list || !limits) return redirect({ href: '/login', locale });
  if (!template) notFound();
  // A CV or a cover letter of the wizard v2: the progressive form with its own preview, and the
  // user's draft.
  const cv = template.fields.includes('sections');
  const letter = template.fields.includes('letter');
  const draft =
    cv || letter
      ? await serverGet(`template-drafts/${encodeURIComponent(id)}`, templateDraftResponseSchema)
      : null;
  const t = await getTranslations('Templates');
  const category =
    template.scope === 'ORGANIZATION'
      ? t('categories.official')
      : isTemplateCategory(template.category)
        ? t(`categories.${template.category}`)
        : template.category;

  return (
    <AppFrame me={me} locale={locale} section="templates" path={`/app/templates/${id}`}>
      <PageHeader
        back={
          <a className={appStyles.back} href={getPathname({ href: '/app/templates', locale })}>
            <ArrowLeft size={16} strokeWidth={1.75} aria-hidden="true" />
            {t('wizard.back')}
          </a>
        }
        title={template.name}
        subtitle={template.description ?? category}
      />
      {cv || letter ? (
        atProjectLimit(list.usage) ? (
          <UsageBanner usage={list.usage} />
        ) : letter ? (
          <LetterWizard
            mode="template"
            template={template}
            limits={limits}
            draft={draft?.draft ?? null}
          />
        ) : (
          <CvWizard
            mode="template"
            template={template}
            limits={limits}
            draft={draft?.draft ?? null}
          />
        )
      ) : (
        <div className={styles.detail}>
          <div className={styles.detailPreview}>
            <TemplatePages name={template.name} images={previewOf(template, locale)} />
            <div className={styles.meta}>
              <Badge tone="neutral">{category}</Badge>
              {template.scope === 'ORGANIZATION' && (
                <Badge tone="accent" icon={BadgeCheck}>
                  {t('gallery.official', { organization: template.organizationName ?? '' })}
                </Badge>
              )}
            </div>
            <p className={styles.muted}>
              {t('wizard.languages', {
                languages: template.languages.map((item) => t(`languages.${item}`)).join(', '),
              })}
            </p>
          </div>
          {atProjectLimit(list.usage) ? (
            <UsageBanner usage={list.usage} />
          ) : (
            <TemplateWizard
              template={template}
              limits={limits}
              initialProfile={profilesFor(template.category).find((item) => item.id === profil)?.id}
            />
          )}
        </div>
      )}
    </AppFrame>
  );
}
