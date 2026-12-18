import { projectLimitsSchema, wizardFormSchema } from '@integris/shared';
import { PageHeader } from '@integris/ui';
import { ArrowLeft } from 'lucide-react';
import type { Locale } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { AppFrame } from '../../../../../../../../components/app/AppFrame';
import appStyles from '../../../../../../../../components/app/app.module.css';
import { authMetadata } from '../../../../../../../../components/auth/AuthChrome';
import { CvWizard } from '../../../../../../../../components/templates/cv-wizard/CvWizard';
import { LetterWizard } from '../../../../../../../../components/templates/letter-wizard/LetterWizard';
import { getPathname, redirect } from '../../../../../../../../i18n/navigation';
import { serverGet } from '../../../../../../../../lib/server-api';
import { requireMe } from '../../../../../../../../lib/session';

interface PageProps {
  params: Promise<{ locale: Locale; id: string }>;
}

export async function generateMetadata({ params }: PageProps) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'CvWizard' });
  return authMetadata(t('metaTitle'));
}

/**
 * The wizard v2 reopened from a CV or cover letter project (screen without mockup): its data file
 * read back, for the owner and the editors; "not found" without that file or that right.
 */
export default async function CvFormPage({ params }: PageProps) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const me = await requireMe(locale);
  if (!me.currentSpaceId) return redirect({ href: '/spaces', locale });
  const [form, limits] = await Promise.all([
    serverGet(`projects/${encodeURIComponent(id)}/form`, wizardFormSchema),
    serverGet('projects/limits', projectLimitsSchema),
  ]);
  if (!limits) return redirect({ href: '/login', locale });
  if (!form) notFound();
  const t = await getTranslations('CvWizard');
  const letter = await getTranslations('LetterWizard');
  const isLetter = 'kind' in form;

  return (
    <AppFrame me={me} locale={locale} section="projects" path={`/app/projects/${id}/formulaire`}>
      <PageHeader
        back={
          <a className={appStyles.back} href={getPathname({ href: `/app/projects/${id}`, locale })}>
            <ArrowLeft size={16} strokeWidth={1.75} aria-hidden="true" />
            {t('latex.back')}
          </a>
        }
        title={isLetter ? letter('metaTitle') : t('metaTitle')}
      />
      {'kind' in form ? (
        <LetterWizard mode="project" projectId={id} form={form} limits={limits} />
      ) : (
        <CvWizard mode="project" projectId={id} form={form} limits={limits} />
      )}
    </AppFrame>
  );
}
