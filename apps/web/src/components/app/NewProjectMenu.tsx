'use client';

import { RowMenu } from '@integris/ui';
import { FileArchive, FilePlus, LayoutTemplate, Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { useRouter } from '../../i18n/navigation';

/** "Nouveau projet" of "Mes projets": blank, from a template, or imported from a ZIP. */
export function NewProjectMenu() {
  const t = useTranslations('Projects');
  const router = useRouter();
  const [open, setOpen] = useState(false);
  return (
    <RowMenu
      label={t('newMenu')}
      text={t('new')}
      icon={Plus}
      open={open}
      onOpenChange={setOpen}
      items={[
        {
          id: 'blank',
          label: t('newBlank'),
          icon: FilePlus,
          onSelect: () => router.push('/app/new'),
        },
        {
          id: 'template',
          label: t('newTemplate'),
          icon: LayoutTemplate,
          onSelect: () => router.push('/app/templates'),
        },
        {
          id: 'zip',
          label: t('newImport'),
          icon: FileArchive,
          onSelect: () => router.push({ pathname: '/app/new', query: { tab: 'zip' } }),
        },
      ]}
    />
  );
}
