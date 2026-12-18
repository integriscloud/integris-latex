'use client';

import type { AuthConfig, MeResponse } from '@integris/shared';
import { Alert, AuthCard, Badge, Button, PasswordField, TextField } from '@integris/ui';
import { Check } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import { type FormEvent, type ReactNode, useState } from 'react';
import { useRouter } from '../../i18n/navigation';
import { apiPost, type ClientError } from '../../lib/api-client';
import styles from './auth-forms.module.css';
import { emailView, passwordView } from './account-view';
import { GoogleMark } from './GoogleButton';
import { useGoogleOutcome } from './google-outcome';
import { ReauthPanel } from './ReauthPanel';
import { useErrorMessage } from './use-auth-request';
import { useCountdown } from './use-countdown';

type Section = 'email' | 'password' | 'google';

interface SectionProps {
  me: MeResponse;
  /**
   * Runs an action that needs a recent confirmation by SMS code: at once while it is valid,
   * otherwise after the identity is confirmed in this section (panel passed as `reauth`).
   */
  withReauth: (run: () => Promise<void>) => void;
  /** The API refused the change (confirmation expired): ask again, then retry. */
  reauthAgain: (run: () => Promise<void>) => void;
  /** Closes the identity confirmation of this section (Annuler). */
  closeReauth: () => void;
  /** The identity confirmation panel, when this section asked for it. */
  reauth: ReactNode;
  /** « Identité confirmée jusqu'à HH:MM », while the confirmation is valid. */
  confirmed: ReactNode;
}

/**
 * E-mail and password of the account. Changing either needs a recent confirmation by SMS code
 * (valid 10 minutes): asked for only when an action needs it, inside that action's section.
 */
export function AccountSecurity({
  me,
  config,
  locale,
}: {
  me: MeResponse;
  config: AuthConfig;
  locale: string;
}) {
  const t = useTranslations('Account');
  const format = useFormatter();
  const [reauthUntil, setReauthUntil] = useState(me.reauthUntil ?? 0);
  const canEdit = useCountdown(reauthUntil * 1000) > 0;
  // The section that asked for the confirmation, and its action, run once it is given.
  const [gate, setGate] = useState<{ section: Section; run: () => Promise<void> } | null>(null);

  const ask = (section: Section, run: () => Promise<void>) => setGate({ section, run });
  const props = (section: Section): Omit<SectionProps, 'me'> => ({
    withReauth: (run) => (canEdit ? void run() : ask(section, run)),
    reauthAgain: (run) => {
      setReauthUntil(0);
      ask(section, run);
    },
    closeReauth: () => setGate((open) => (open?.section === section ? null : open)),
    reauth:
      gate?.section === section && me.user.phone ? (
        <ReauthPanel
          embedded
          phone={me.user.phone}
          locale={locale}
          otpLength={config.otpLength}
          onConfirmed={(until) => {
            setReauthUntil(until);
            setGate(null);
            void gate.run();
          }}
        />
      ) : null,
    confirmed: canEdit ? (
      <Alert tone="success">
        {t('reauthDone', {
          time: format.dateTime(new Date(reauthUntil * 1000), {
            hour: '2-digit',
            minute: '2-digit',
          }),
        })}
      </Alert>
    ) : null,
  });

  return (
    <>
      <EmailSection me={me} locale={locale} {...props('email')} />
      <PasswordSection me={me} config={config} {...props('password')} />
      {config.google && <GoogleSection me={me} locale={locale} {...props('google')} />}
    </>
  );
}

/**
 * The e-mail address: a confirmed one is shown with « Modifier l'adresse »; a new one is attached
 * only once its link is opened (the confirmed one stays until then); without one, the form.
 */
function EmailSection({
  me,
  locale,
  withReauth,
  reauthAgain,
  closeReauth,
  reauth,
  confirmed,
}: SectionProps & { locale: string }) {
  const t = useTranslations('Account');
  const ta = useTranslations('Auth');
  const message = useErrorMessage();
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState<'send' | 'resend' | 'cancel' | null>(null);
  const [notice, setNotice] = useState<'sent' | 'canceled' | null>(null);
  const [sentTo, setSentTo] = useState('');
  const [error, setError] = useState<ClientError | null>(null);
  const view = emailView(me.user, editing);
  const { confirmed: current, waiting } = view;

  const sendLink = (address: string, kind: 'send' | 'resend') => {
    const run = async () => {
      setBusy(kind);
      setError(null);
      setNotice(null);
      const result = await apiPost('auth/email', { email: address, locale });
      setBusy(null);
      if (!result.ok) {
        if (result.error.code === 'reauth_required') return reauthAgain(run);
        return setError(result.error);
      }
      setSentTo(address.trim().toLowerCase());
      setNotice('sent');
      setEditing(false);
      setEmail('');
      router.refresh();
    };
    withReauth(run);
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setEditing(true);
    sendLink(email, 'send');
  };

  const cancelWaiting = async () => {
    setBusy('cancel');
    setError(null);
    setNotice(null);
    const result = await apiPost('auth/email/cancel', {});
    setBusy(null);
    if (!result.ok) return setError(result.error);
    closeReauth();
    setNotice('canceled');
    router.refresh();
  };

  const stopEditing = () => {
    setEditing(false);
    setEmail('');
    setError(null);
    closeReauth();
  };

  return (
    <AuthCard>
      <section className={styles.section} aria-labelledby="account-email">
        <h2 className={styles.sectionTitle} id="account-email">
          {t('emailTitle')}
        </h2>
        <p className={styles.muted}>{t('emailText')}</p>
        {current && (
          <div className={styles.valueBox}>
            <p className={styles.value}>
              <span>{current}</span>
              <Badge tone="success" icon={Check}>
                {t('emailConfirmed')}
              </Badge>
            </p>
            {view.canChange && (
              <Button
                variant="secondary"
                onClick={() => {
                  setNotice(null);
                  setEditing(true);
                }}
              >
                {t('emailChange')}
              </Button>
            )}
          </div>
        )}
        {notice === 'sent' && <Alert tone="success">{t('emailSent', { email: sentTo })}</Alert>}
        {notice === 'canceled' && <Alert tone="success">{t('emailCanceled')}</Alert>}
        {waiting && (
          <div className={styles.section}>
            <p className={styles.text}>{t('emailWaiting', { email: waiting })}</p>
            <p className={styles.muted}>
              {current ? t('emailWaitingKeeps') : t('emailWaitingOpen')}
            </p>
            {error && <Alert tone="error">{message(error)}</Alert>}
            {reauth}
            <div className={styles.actions}>
              <Button
                variant="secondary"
                busy={busy === 'resend'}
                disabled={busy !== null}
                onClick={() => sendLink(waiting, 'resend')}
              >
                {busy === 'resend' ? t('emailSubmitting') : t('emailResend')}
              </Button>
              <Button
                variant="ghost"
                busy={busy === 'cancel'}
                disabled={busy !== null}
                aria-label={t('emailCancelWaitingLabel', { email: waiting })}
                onClick={cancelWaiting}
              >
                {t('cancel')}
              </Button>
            </div>
          </div>
        )}
        {view.form && (
          <>
            <form onSubmit={submit} noValidate className={styles.form}>
              {editing && confirmed}
              <TextField
                label={current ? t('emailNew') : ta('fields.email')}
                type="email"
                autoComplete="email"
                placeholder={ta('fields.emailPlaceholder')}
                value={email}
                autoFocus={editing && !reauth}
                onChange={(event) => setEmail(event.target.value)}
                error={error ? message(error) : undefined}
                required
              />
              <div className={styles.actions}>
                <Button type="submit" variant="secondary" busy={busy === 'send'}>
                  {busy === 'send' ? t('emailSubmitting') : t('emailSubmit')}
                </Button>
                {view.canCloseForm && (
                  <Button
                    variant="ghost"
                    aria-label={t('emailCancelEditLabel')}
                    onClick={stopEditing}
                  >
                    {t('cancel')}
                  </Button>
                )}
              </div>
            </form>
            {/* Outside the form: the code step is a form of its own. */}
            {reauth}
          </>
        )}
      </section>
    </AuthCard>
  );
}

/**
 * The password (needs a confirmed e-mail address): once set, « Mot de passe défini » with
 * « Changer le mot de passe »; otherwise the form, optional.
 */
function PasswordSection({
  me,
  config,
  withReauth,
  reauthAgain,
  closeReauth,
  reauth,
  confirmed,
}: SectionProps & { config: AuthConfig }) {
  const t = useTranslations('Account');
  const ta = useTranslations('Auth');
  const message = useErrorMessage();
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<ClientError | null>(null);
  const view = passwordView(me.user, editing);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setEditing(true);
    const newPassword = password;
    const run = async () => {
      setBusy(true);
      setError(null);
      setSaved(false);
      const result = await apiPost('auth/password', { newPassword });
      setBusy(false);
      if (!result.ok) {
        if (result.error.code === 'reauth_required') return reauthAgain(run);
        return setError(result.error);
      }
      setSaved(true);
      setEditing(false);
      setPassword('');
      router.refresh();
    };
    withReauth(run);
  };

  const stopEditing = () => {
    setEditing(false);
    setPassword('');
    setError(null);
    closeReauth();
  };

  return (
    <AuthCard>
      <section className={styles.section} aria-labelledby="account-password">
        <h2 className={styles.sectionTitle} id="account-password">
          {t('passwordTitle')}
        </h2>
        {view.optionalText && <p className={styles.muted}>{t('passwordText')}</p>}
        {saved && <Alert tone="success">{t('passwordSaved')}</Alert>}
        {view.needsEmail ? (
          <Alert tone="info">{t('passwordNeedsEmail')}</Alert>
        ) : (
          <>
            {view.isSet && (
              <div className={styles.valueBox}>
                <p className={styles.value}>
                  <Badge tone="success" icon={Check}>
                    {t('passwordSet')}
                  </Badge>
                </p>
                <Button
                  variant="secondary"
                  onClick={() => {
                    setSaved(false);
                    setEditing(true);
                  }}
                >
                  {t('passwordChange')}
                </Button>
              </div>
            )}
            {view.form && (
              <>
                <form onSubmit={submit} noValidate className={styles.form}>
                  {editing && confirmed}
                  {/* Lets password managers attach the password to the right account. */}
                  <input
                    type="email"
                    name="username"
                    autoComplete="username"
                    value={me.user.email ?? ''}
                    readOnly
                    hidden
                  />
                  <PasswordField
                    label={ta('fields.newPassword')}
                    showLabel={ta('fields.showPassword')}
                    hideLabel={ta('fields.hidePassword')}
                    autoComplete="new-password"
                    help={ta('fields.passwordHelp', { min: config.passwordMinLength })}
                    value={password}
                    autoFocus={editing && !reauth}
                    onChange={(event) => setPassword(event.target.value)}
                    required
                  />
                  {error && <Alert tone="error">{message(error)}</Alert>}
                  <div className={styles.actions}>
                    <Button type="submit" variant="secondary" busy={busy}>
                      {busy ? t('passwordSubmitting') : t('passwordSubmit')}
                    </Button>
                    {view.canCloseForm && (
                      <Button
                        variant="ghost"
                        aria-label={t('passwordCancelLabel')}
                        onClick={stopEditing}
                      >
                        {t('cancel')}
                      </Button>
                    )}
                  </div>
                </form>
                {/* Outside the form: the code step is a form of its own. */}
                {reauth}
              </>
            )}
          </>
        )}
      </section>
    </AuthCard>
  );
}

/**
 * The Google account linked to this one (decision of 18 December 2026): linked here only, never
 * by the address, after a confirmation by SMS code; unlinked the same way. Linking goes to Google
 * and comes back here (`#google=linked`, `already_linked`, `cancelled`, `failed`).
 */
function GoogleSection({
  me,
  locale,
  withReauth,
  reauthAgain,
  reauth,
}: SectionProps & { locale: string }) {
  const t = useTranslations('Account');
  const message = useErrorMessage();
  const format = useFormatter();
  const router = useRouter();
  const [outcome] = useGoogleOutcome();
  const [busy, setBusy] = useState(false);
  const [unlinked, setUnlinked] = useState(false);
  const [error, setError] = useState<ClientError | null>(null);
  const linked = me.user.google;

  const link = () => {
    const run = async () => {
      setBusy(true);
      setError(null);
      const result = await apiPost<{ url: string }>('auth/google/link', { locale });
      if (!result.ok) {
        setBusy(false);
        if (result.error.code === 'reauth_required') return reauthAgain(run);
        return setError(result.error);
      }
      // Off to Google, which sends back to this page.
      window.location.assign(result.data.url);
    };
    withReauth(run);
  };

  const unlink = () => {
    const run = async () => {
      setBusy(true);
      setError(null);
      const result = await apiPost('auth/google/unlink');
      setBusy(false);
      if (!result.ok) {
        if (result.error.code === 'reauth_required') return reauthAgain(run);
        return setError(result.error);
      }
      setUnlinked(true);
      router.refresh();
    };
    withReauth(run);
  };

  const notice =
    outcome === 'linked' && linked ? (
      <Alert tone="success">{t('googleDone')}</Alert>
    ) : outcome === 'already_linked' ? (
      <Alert tone="error">{t('googleAlready')}</Alert>
    ) : outcome === 'cancelled' ? (
      <Alert tone="info">{t('googleCancelled')}</Alert>
    ) : outcome === 'failed' ? (
      <Alert tone="error">{t('googleFailed')}</Alert>
    ) : unlinked && !linked ? (
      <Alert tone="success">{t('googleUnlinked')}</Alert>
    ) : null;

  return (
    <AuthCard>
      <section className={styles.section} aria-labelledby="account-google">
        <h2 className={styles.sectionTitle} id="account-google">
          {t('googleTitle')}
        </h2>
        <p className={styles.muted}>{t('googleText')}</p>
        {notice}
        {error && <Alert tone="error">{message(error)}</Alert>}
        {linked ? (
          <div className={styles.valueBox}>
            <span className={styles.value}>
              <GoogleMark />
              {linked.email
                ? t('googleLinked', {
                    email: linked.email,
                    date: format.dateTime(new Date(linked.linkedAt), { dateStyle: 'long' }),
                  })
                : t('googleLinkedNoEmail', {
                    date: format.dateTime(new Date(linked.linkedAt), { dateStyle: 'long' }),
                  })}
            </span>
            <Button variant="secondary" busy={busy} onClick={unlink}>
              {t('googleUnlink')}
            </Button>
          </div>
        ) : (
          <div>
            <Button variant="secondary" busy={busy} onClick={link}>
              <GoogleMark />
              {t('googleLink')}
            </Button>
          </div>
        )}
        {reauth}
      </section>
    </AuthCard>
  );
}
