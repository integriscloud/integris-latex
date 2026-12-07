'use client';

import type { ProjectRoleValue } from '@integris/shared';
import { Badge } from '@integris/ui';
import { Eye } from 'lucide-react';
import { useTranslations } from 'next-intl';

/**
 * Role of the user on a project, and the read-only state. `owned: false` leaves out the badge of
 * the owner (a list that already says who owns each project).
 */
export function ProjectBadges({
  role,
  readOnly,
  owned = true,
}: {
  role: ProjectRoleValue;
  readOnly: boolean;
  owned?: boolean;
}) {
  const t = useTranslations('App');
  return (
    <>
      {(owned || role !== 'OWNER') && (
        <Badge tone={role === 'OWNER' ? 'action' : role === 'SUPERVISOR' ? 'accent' : 'neutral'}>
          {t(`roles.${role}`)}
        </Badge>
      )}
      {readOnly && (
        <Badge tone="warning" icon={Eye}>
          {t('readOnly')}
        </Badge>
      )}
    </>
  );
}
