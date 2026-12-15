'use client';

import {
  API_PREFIX,
  BETA_MODES,
  type BetaMode,
  PROBLEM_REPORT_MAX_LENGTH,
  reportPath,
} from '@integris/shared';
import { Alert, Button, Dialog, TextAreaField } from '@integris/ui';
import { MessageSquareWarning, X } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { createContext, type ReactNode, useCallback, useContext, useEffect, useState } from 'react';
import { apiPost, type ClientError } from '../../lib/api-client';
import { useApiErrorMessage } from '../app/use-api-error';
import styles from './beta.module.css';

// Closed beta (docs/spec.md, "décisions étape 15"): banner on every page and "Signaler un
// problème". The mode is server configuration, read once per browser session from the API so
// that statically rendered pages follow it too.

const MODE_KEY = 'integris-beta-mode';
const HIDDEN_KEY = 'integris-beta-banner-hidden';

interface BetaContextValue {
  mode: BetaMode;
  openReport: () => void;
}

const BetaContext = createContext<BetaContextValue>({ mode: 'off', openReport: () => {} });

/** Mode of the beta and the report dialog, for the buttons of the app frame and the editor. */
export const useBeta = () => useContext(BetaContext);

function stored(key: string): string | null {
  try {
    return sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

function store(key: string, value: string): void {
  try {
    sessionStorage.setItem(key, value);
  } catch {
    // Private browsing or storage refused: the banner simply shows again.
  }
}

async function fetchMode(): Promise<BetaMode> {
  const cached = stored(MODE_KEY);
  if (cached === 'off' || cached === 'closed') return cached;
  const response = await fetch(`/${API_PREFIX}/auth/config`, { credentials: 'same-origin' });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  // Only the mode is read (no schema library in the code of every page).
  const { betaMode } = (await response.json()) as { betaMode?: unknown };
  if (!BETA_MODES.includes(betaMode as BetaMode)) throw new Error('Unknown beta mode');
  store(MODE_KEY, betaMode as BetaMode);
  return betaMode as BetaMode;
}

export function BetaProvider({ children }: { children: ReactNode }) {
  // 'off' until the API answers, on the server and in the browser alike (same first render).
  const [mode, setMode] = useState<BetaMode>('off');
  const [hidden, setHidden] = useState(
    () => typeof window !== 'undefined' && stored(HIDDEN_KEY) === '1',
  );
  const [reportOpen, setReportOpen] = useState(false);

  useEffect(() => {
    fetchMode().then(setMode, () => {
      // API unreachable: no banner, the pages say so themselves.
    });
  }, []);

  const openReport = useCallback(() => setReportOpen(true), []);

  return (
    <BetaContext.Provider value={{ mode, openReport }}>
      {mode === 'closed' && !hidden && (
        <BetaBanner
          onReport={openReport}
          onHide={() => {
            store(HIDDEN_KEY, '1');
            setHidden(true);
          }}
        />
      )}
      {children}
      {mode === 'closed' && <ReportDialog open={reportOpen} onClose={() => setReportOpen(false)} />}
    </BetaContext.Provider>
  );
}

function BetaBanner({ onReport, onHide }: { onReport: () => void; onHide: () => void }) {
  const t = useTranslations('Beta');
  return (
    <div className={styles.banner} role="region" aria-label={t('bannerLabel')}>
      <p className={styles.text}>
        <strong className={styles.badge}>{t('badge')}</strong> {t('bannerText')}{' '}
        <button type="button" className={styles.link} onClick={onReport}>
          {t('report')}
        </button>
      </p>
      <button type="button" className={styles.hide} aria-label={t('hideBanner')} onClick={onHide}>
        <X size={20} strokeWidth={1.75} aria-hidden="true" />
      </button>
    </div>
  );
}

/** "Signaler un problème": the message, with the page path and the window size. */
function ReportDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useTranslations('Beta');
  const locale = useLocale();
  const errorMessage = useApiErrorMessage(locale);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ClientError | null>(null);
  const [sent, setSent] = useState(false);

  const close = () => {
    onClose();
    setError(null);
    if (sent) {
      setSent(false);
      setMessage('');
    }
  };

  const submit = async () => {
    if (sent) return close();
    if (!message.trim()) return;
    setBusy(true);
    setError(null);
    const result = await apiPost('beta/reports', {
      // The path only: the query and the fragment can hold tokens (invitations, public links).
      path: reportPath(window.location.pathname),
      message: message.trim(),
      locale,
      viewport: `${Math.round(window.innerWidth)}x${Math.round(window.innerHeight)}`,
    });
    setBusy(false);
    if (result.ok) setSent(true);
    else setError(result.error);
  };

  return (
    <Dialog
      open={open}
      title={t('reportTitle')}
      closeLabel={t('close')}
      onClose={close}
      onSubmit={() => void submit()}
      actions={
        sent ? (
          <Button type="submit">{t('close')}</Button>
        ) : (
          <>
            <Button type="button" variant="secondary" onClick={close}>
              {t('cancel')}
            </Button>
            <Button type="submit" busy={busy} disabled={!message.trim()}>
              {busy ? t('sending') : t('send')}
            </Button>
          </>
        )
      }
    >
      {sent ? (
        <Alert tone="success">{t('sent')}</Alert>
      ) : (
        <>
          <TextAreaField
            label={t('message')}
            help={t('messageHelp')}
            maxLength={PROBLEM_REPORT_MAX_LENGTH}
            rows={6}
            value={message}
            onChange={(event) => setMessage(event.target.value)}
            required
          />
          <p className={styles.help}>{t('privacy')}</p>
          {error && (
            <Alert tone="error">
              {error.code === 'unauthenticated' || error.code === 'forbidden_origin'
                ? t('signInFirst')
                : errorMessage(error)}
            </Alert>
          )}
        </>
      )}
    </Dialog>
  );
}

/** Button of the app frame: shown only during the closed beta. */
export function ReportProblemButton() {
  const t = useTranslations('Beta');
  const { mode, openReport } = useBeta();
  if (mode !== 'closed') return null;
  return (
    <button type="button" className={styles.reportButton} onClick={openReport}>
      <MessageSquareWarning size={20} strokeWidth={1.75} aria-hidden="true" />
      <span>{t('report')}</span>
    </button>
  );
}

/** Entry of the editor's settings menu: shown only during the closed beta. */
export function ReportProblemMenuButton() {
  const t = useTranslations('Beta');
  const { mode, openReport } = useBeta();
  if (mode !== 'closed') return null;
  return (
    <Button variant="secondary" onClick={openReport}>
      <MessageSquareWarning size={20} strokeWidth={1.75} aria-hidden="true" />
      {t('report')}
    </Button>
  );
}
