'use client';

import { CV_DATA_FILE, CV_PENDING_LABELS, type CvForm } from '@integris/shared';
import { Button, Dialog } from '@integris/ui';
import { ClipboardList } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { type MouseEvent, type ReactNode, useState } from 'react';
import { useRouter } from '../../../i18n/navigation';
import { apiRead } from '../../../lib/api-client';
import styles from './cv-wizard.module.css';

export interface CvActions {
  /** "Modifier avec le formulaire", for a CV project the user may edit. */
  formButton: ReactNode;
  /** Called on a click on the PDF download link: lists the samples left first. */
  onDownload: ((event: MouseEvent<HTMLAnchorElement>, url: string) => void) | undefined;
  dialog: ReactNode;
}

/**
 * The wizard v2 seen from the editor of a CV project (docs/spec.md, "Lot Perfectionnement V1",
 * point 3 bis): the form can be reopened at any time, and the samples left are listed before each
 * download of the PDF ("Télécharger quand même" or "Compléter").
 */
export function useCvActions(
  project: { id: string; files: readonly { path: string }[] },
  canEdit: boolean,
  flush: () => Promise<boolean>,
): CvActions {
  const t = useTranslations('CvWizard');
  const locale = useLocale() === 'en' ? 'en' : 'fr';
  const router = useRouter();
  const [check, setCheck] = useState<{ url: string; pending: CvForm['pending'] } | null>(null);
  const isCv = project.files.some((file) => file.path === CV_DATA_FILE);
  if (!isCv) return { formButton: null, onDownload: undefined, dialog: null };

  const openForm = async () => {
    // The form reads the stored file: the editor's last keystrokes are saved first.
    await flush();
    router.push(`/app/projects/${project.id}/formulaire`);
  };
  const onDownload = (event: MouseEvent<HTMLAnchorElement>, url: string) => {
    event.preventDefault();
    void (async () => {
      await flush();
      const result = await apiRead<{ pending: CvForm['pending'] }>(
        `projects/${project.id}/form/pending`,
      );
      if (result.ok && result.data.pending.length) setCheck({ url, pending: result.data.pending });
      else window.location.assign(url);
    })();
  };
  return {
    formButton: canEdit ? (
      <Button variant="secondary" onClick={() => void openForm()}>
        <ClipboardList size={20} strokeWidth={1.75} aria-hidden="true" />
        {t('openForm')}
      </Button>
    ) : null,
    onDownload,
    dialog: (
      <Dialog
        open={check !== null}
        title={t('download.title')}
        closeLabel={t('preview.close')}
        onClose={() => setCheck(null)}
        actions={
          <>
            {canEdit && (
              <Button variant="secondary" onClick={() => void openForm()}>
                {t('download.complete')}
              </Button>
            )}
            <Button
              onClick={() => {
                if (check) window.location.assign(check.url);
                setCheck(null);
              }}
            >
              {t('download.anyway')}
            </Button>
          </>
        }
      >
        <p>{t('download.intro')}</p>
        <ul className={styles.pending}>
          {check?.pending.map((item) => (
            <li key={item}>{CV_PENDING_LABELS[item][locale]}</li>
          ))}
        </ul>
      </Dialog>
    ),
  };
}
