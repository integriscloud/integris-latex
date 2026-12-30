'use client';

import { AppUser } from '@integris/ui';
import { LogOut, UserRound } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useRouter } from '../../i18n/navigation';
import { LogoutButton, useLogout } from '../auth/LogoutButton';

/**
 * Signed-in user at the bottom of the side menu: "Se déconnecter" always shown, and a menu on the
 * name ("Mon compte", "Se déconnecter").
 */
export function AccountMenu({ name }: { name: string }) {
  const t = useTranslations('App');
  const ta = useTranslations('Account');
  const router = useRouter();
  const { logout } = useLogout();
  return (
    <AppUser
      name={name}
      action={<LogoutButton inverse />}
      menuLabel={t('accountMenu')}
      menuItems={[
        {
          id: 'account',
          label: t('nav.account'),
          icon: UserRound,
          onSelect: () => router.push('/account'),
        },
        { id: 'logout', label: ta('logout'), icon: LogOut, onSelect: () => void logout() },
      ]}
    />
  );
}
