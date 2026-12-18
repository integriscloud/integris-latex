import { adminWaitlistSchema, LOCALES } from '@integris/shared';
import { PageHeader } from '@integris/ui';
import type { Locale } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { AdminFrame } from '../../../../../../components/admin/AdminFrame';
import { type InviteMessages, WaitlistView } from '../../../../../../components/admin/WaitlistView';
import { authMetadata } from '../../../../../../components/auth/AuthChrome';
import { requireSuperAdmin } from '../../../../../../lib/admin';
import { serverGet } from '../../../../../../lib/server-api';

interface PageProps {
  params: Promise<{ locale: Locale }>;
}

export async function generateMetadata({ params }: PageProps) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'Admin' });
  return authMetadata(t('waitlist.title'));
}

/** Back-office: waiting list of the closed beta ("Demander un accès"; screen without mockup). */
export default async function AdminWaitlistPage({ params }: PageProps) {
  const { locale } = await params;
  setRequestLocale(locale);
  const me = await requireSuperAdmin(locale);
  const data = await serverGet('admin/waitlist', adminWaitlistSchema);
  if (!data) notFound();
  const t = await getTranslations('Admin');
  // The message to copy is written in the language of the person who asked, not of the page.
  const messages = Object.fromEntries(
    await Promise.all(
      LOCALES.map(async (language) => {
        const tm = await getTranslations({ locale: language, namespace: 'Admin.waitlist' });
        return [
          language,
          {
            named: tm.raw('inviteMessage') as string,
            anonymous: tm.raw('inviteMessageAnonymous') as string,
          },
        ] as const;
      }),
    ),
  ) as InviteMessages;
  return (
    <AdminFrame me={me} locale={locale} section="waitlist" path="/admin/waitlist">
      <PageHeader title={t('waitlist.title')} subtitle={t('waitlist.subtitle')} />
      <WaitlistView initial={data} messages={messages} />
    </AdminFrame>
  );
}
