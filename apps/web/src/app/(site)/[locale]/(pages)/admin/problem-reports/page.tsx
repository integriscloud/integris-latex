import { adminProblemReportListSchema } from '@integris/shared';
import { PageHeader } from '@integris/ui';
import type { Locale } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { AdminFrame } from '../../../../../../components/admin/AdminFrame';
import { ProblemReportsView } from '../../../../../../components/admin/ProblemReportsView';
import { authMetadata } from '../../../../../../components/auth/AuthChrome';
import { requireSuperAdmin } from '../../../../../../lib/admin';
import { serverGet } from '../../../../../../lib/server-api';

interface PageProps {
  params: Promise<{ locale: Locale }>;
}

export async function generateMetadata({ params }: PageProps) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'Admin' });
  return authMetadata(t('problemReports.title'));
}

/** Back-office: problem reports of the closed beta (step 15, screen without mockup). */
export default async function AdminProblemReportsPage({ params }: PageProps) {
  const { locale } = await params;
  setRequestLocale(locale);
  const me = await requireSuperAdmin(locale);
  const data = await serverGet('admin/problem-reports', adminProblemReportListSchema);
  if (!data) notFound();
  const t = await getTranslations('Admin');
  return (
    <AdminFrame me={me} locale={locale} section="problemReports" path="/admin/problem-reports">
      <PageHeader title={t('problemReports.title')} subtitle={t('problemReports.subtitle')} />
      <ProblemReportsView initial={data} />
    </AdminFrame>
  );
}
