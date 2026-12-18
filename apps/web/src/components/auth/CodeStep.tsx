'use client';

import { Alert, Button, OtpInput, useShake } from '@integris/ui';
import { useTranslations } from 'next-intl';
import { type FormEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import styles from './auth-forms.module.css';
import { useCountdown } from './use-countdown';

export interface CodeStepProps {
  phone: string;
  length: number;
  /** Timestamp (ms) from which a new code can be requested. */
  resendAt: number;
  submitLabel: string;
  busyLabel: string;
  busy: boolean;
  error?: string;
  /** Extra content under the error, e.g. a link to sign up. */
  errorAction?: ReactNode;
  notice?: ReactNode;
  onSubmit: (code: string) => void;
  onResend: () => void;
  /** Shown as « Modifier le numéro » when the user typed the number. */
  onChangeNumber?: () => void;
}

/**
 * Entry of the SMS code: one box per digit (typed, pasted or filled in by the phone), sent as
 * soon as the last digit is there; a refused code shakes the boxes, empties them and puts the
 * cursor back in the first one. Resend after the delay, shown by a shrinking bar.
 */
export function CodeStep({
  phone,
  length,
  resendAt,
  submitLabel,
  busyLabel,
  busy,
  error,
  errorAction,
  notice,
  onSubmit,
  onResend,
  onChangeNumber,
}: CodeStepProps) {
  const t = useTranslations('Auth');
  const [code, setCode] = useState('');
  const [incomplete, setIncomplete] = useState(false);
  const wait = useCountdown(resendAt);
  const [digits, shake] = useShake<HTMLDivElement>();
  // The complete code already sent: typing it again after a refusal sends it again.
  const sent = useRef('');
  const complete = new RegExp(`^\\d{${length}}$`).test(code);

  const send = (value: string) => {
    sent.current = value;
    setIncomplete(false);
    onSubmit(value);
  };

  useEffect(() => {
    if (!complete) sent.current = '';
    else if (!busy && sent.current !== code) send(code);
    // Only a new complete code is sent; `send` reads the latest props.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, complete]);

  // A refused code (a new error: the parent clears it before each try) is emptied at once…
  const [shownError, setShownError] = useState(error);
  if (error !== shownError) {
    setShownError(error);
    if (error) setCode('');
  }
  // …shaken, and the cursor goes back to the first box.
  useEffect(() => {
    if (!error) return;
    shake();
    digits.current?.querySelector('input')?.focus();
  }, [error, shake, digits]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    if (!complete) {
      setIncomplete(true);
      shake();
      return;
    }
    send(code);
  };

  return (
    <form onSubmit={submit} noValidate className={styles.form}>
      <p className={styles.text}>
        {t('code.sentTo', { phone })}{' '}
        {onChangeNumber && (
          <Button variant="ghost" onClick={onChangeNumber}>
            {t('code.changeNumber')}
          </Button>
        )}
      </p>
      <div ref={digits}>
        <OtpInput
          label={t('fields.code')}
          digitLabel={(index, total) => t('fields.codeDigit', { index, length: total })}
          length={length}
          value={code}
          onChange={(value) => {
            setCode(value);
            setIncomplete(false);
          }}
          error={incomplete ? t('code.incomplete', { length }) : undefined}
          autoFocus
        />
      </div>
      {error && (
        <Alert tone="error">
          <span>{error}</span>
          {errorAction}
        </Alert>
      )}
      {notice}
      <Button type="submit" size="large" fullWidth busy={busy} busyLabel={busyLabel}>
        {submitLabel}
      </Button>
      <div className={styles.resend}>
        <Button variant="ghost" onClick={onResend} disabled={wait > 0 || busy}>
          {wait > 0 ? t('code.resendIn', { seconds: wait }) : t('code.resend')}
        </Button>
        {wait > 0 && (
          <span
            key={resendAt}
            className={styles.countdown}
            aria-hidden="true"
            // The bar empties in the time left (CSS variable, no inline style in the markup).
            ref={(bar) => bar?.style.setProperty('--wait', `${wait}s`)}
          />
        )}
      </div>
    </form>
  );
}
