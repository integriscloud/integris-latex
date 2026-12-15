'use client';

import {
  CV_DATA_FILE,
  CV_PENDING_LABELS,
  type CvForm,
  LETTER_DATA_FILE,
  LETTER_PENDING_LABELS,
  type LetterForm,
} from '@integris/shared';
import { Button, Dialog, IconButton } from '@integris/ui';
import { ClipboardList } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { type MouseEvent, type ReactNode, useState } from 'react';
import { useRouter } from '../../../i18n/navigation';
import { apiRead } from '../../../lib/api-client';
import styles from './cv-wizard.module.css';

export interface CvActions {
  /** "Modifier avec l'assistant", for a CV or letter project the user may edit. */
  formButton: ReactNode;
  /** The same, as an icon in the editor's header: always in sight. */
  headerButton: ReactNode;
  /** Called on a click on the PDF download link: lists the samples left first. */
  onDownload: ((event: MouseEvent<HTMLAnchorElement>, url: string) => void) | undefined;
  dialog: ReactNode;
}

/**
 * The wizard v2 seen from the editor of a CV or cover letter project (docs/spec.md, "Lot Perfectionnement V1",
 * point 3 bis): the form can be reopened at any time, and the samples left are listed before each
 * download of the PDF ("Télécharger quand même" or "Compléter").
 */
export function useCvActions(
  project: { id: string; files: readonly { path: string }[] },
  canEdit: boolean,
  flush: () => Promise<boolean>,
): CvActions {
  const t = useTranslations('CvWizard');
  const letterT = useTranslations('LetterWizard');
  const locale = useLocale() === 'en' ? 'en' : 'fr';
  const router = useRouter();
  const [check, setCheck] = useState<{
    url: string;
    pending: (CvForm['pending'][number] | LetterForm['pending'][number])[];
  } | null>(null);
  const isCv = project.files.some((file) => file.path === CV_DATA_FILE);
  const isLetter = !isCv && project.files.some((file) => file.path === LETTER_DATA_FILE);
  if (!isCv && !isLetter)
    return { formButton: null, headerButton: null, onDownload: undefined, dialog: null };

  const openForm = async () => {
    // The form reads the stored file: the editor's last keystrokes are saved first.
    await flush();
    router.push(`/app/projects/${project.id}/formulaire`);
  };
  const onDownload = (event: MouseEvent<HTMLAnchorElement>, url: string) => {
    event.preventDefault();
    void (async () => {
      await flush();
      const result = await apiRead<{
        pending: (CvForm['pending'][number] | LetterForm['pending'][number])[];
      }>(`projects/${project.id}/form/pending`);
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
    headerButton: canEdit ? (
      <IconButton icon={ClipboardList} label={t('openForm')} onClick={() => void openForm()} />
    ) : null,
    onDownload,
    dialog: (
      <Dialog
        open={check !== null}
        title={isLetter ? letterT('download.title') : t('download.title')}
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
            <li key={item}>
              {
                (isLetter
                  ? LETTER_PENDING_LABELS[item as LetterForm['pending'][number]]
                  : CV_PENDING_LABELS[item as CvForm['pending'][number]])[locale]
              }
            </li>
          ))}
        </ul>
      </Dialog>
    ),
  };
}
