'use client';

import { Button, type ButtonProps } from '@integris/ui';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { useRouter } from '../../i18n/navigation';
import { apiPost } from '../../lib/api-client';

/**
 * Signs out this session (or every session), then goes to the sign-in page, or stays on the page
 * (`stay`, public site) shown again signed out.
 */
export function useLogout({ everywhere = false, stay = false } = {}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const logout = async () => {
    setBusy(true);
    await apiPost(everywhere ? 'auth/logout-all' : 'auth/logout');
    if (!stay) router.replace('/login');
    router.refresh();
    if (stay) setBusy(false);
  };
  return { busy, logout };
}

/** Signs out this session (or every session) and goes back to the sign-in page. */
export function LogoutButton({
  everywhere = false,
  inverse = false,
  variant,
  stay = false,
}: {
  everywhere?: boolean;
  /** On the dark side menu. */
  inverse?: boolean;
  variant?: ButtonProps['variant'];
  /** Stays on the page (public site), shown again signed out, instead of the sign-in page. */
  stay?: boolean;
}) {
  const t = useTranslations('Account');
  const { busy, logout } = useLogout({ everywhere, stay });

  return (
    <Button
      variant={variant ?? (everywhere ? 'secondary' : inverse ? 'inverse' : 'ghost')}
      busy={busy}
      onClick={logout}
    >
      {busy ? t('loggingOut') : everywhere ? t('logoutAll') : t('logout')}
    </Button>
  );
}
