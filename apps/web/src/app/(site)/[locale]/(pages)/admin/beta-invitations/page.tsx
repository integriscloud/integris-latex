import { adminBetaInvitationListSchema } from '@integris/shared';
import { PageHeader } from '@integris/ui';
import type { Locale } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { AdminFrame } from '../../../../../../components/admin/AdminFrame';
import { BetaInvitationsView } from '../../../../../../components/admin/BetaInvitationsView';
import { authMetadata } from '../../../../../../components/auth/AuthChrome';
import { requireSuperAdmin } from '../../../../../../lib/admin';
import { serverGet } from '../../../../../../lib/server-api';

interface PageProps {
  params: Promise<{ locale: Locale }>;
}

export async function generateMetadata({ params }: PageProps) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'Admin' });
  return authMetadata(t('betaInvitations.title'));
}

/** Back-office: invitation codes of the closed beta (step 15, screen without mockup). */
export default async function AdminBetaInvitationsPage({ params }: PageProps) {
  const { locale } = await params;
  setRequestLocale(locale);
  const me = await requireSuperAdmin(locale);
  const data = await serverGet('admin/beta-invitations', adminBetaInvitationListSchema);
  if (!data) notFound();
  const t = await getTranslations('Admin');
  return (
    <AdminFrame me={me} locale={locale} section="betaInvitations" path="/admin/beta-invitations">
      <PageHeader title={t('betaInvitations.title')} subtitle={t('betaInvitations.subtitle')} />
      <BetaInvitationsView initial={data} />
    </AdminFrame>
  );
}
