'use client';

import {
  type AuthConfig,
  formatPhone,
  type GooglePending,
  normalizePhone,
  type SignupResponse,
} from '@integris/shared';
import {
  Alert,
  AuthCard,
  AuthHeading,
  Button,
  ButtonLink,
  Checkbox,
  PhoneField,
  ProgressBar,
  TextField,
  useShake,
} from '@integris/ui';
import { Check, Gift } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import { type FormEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import { getPathname, Link, useRouter } from '../../i18n/navigation';
import { apiGet, apiPost, type ClientError } from '../../lib/api-client';
import styles from './auth-forms.module.css';
import { CaptchaNotice } from './CaptchaNotice';
import { GoogleButton, OrDivider } from './GoogleButton';
import { useGoogleOutcome } from './google-outcome';
import { CodeStep } from './CodeStep';
import { useAuthRequest, useErrorMessage } from './use-auth-request';
import { invitationReturnFromHash } from './token-from-hash';

type Step = 0 | 1 | 2;

export interface SignupFormProps {
  config: AuthConfig;
  locale: 'fr' | 'en';
  /** Out of the closed beta: days of the Standard trial, offered after the sign-up. */
  trialDays?: number | null;
}

/**
 * Sign-up in three steps (profile, the SMS code, the account ready) under a progress bar; each
 * step slides in from the side it comes from (backwards when going back), its first field gets
 * the focus, a refused entry shakes the form and its message is announced.
 */
export function SignupForm({ config, locale, trialDays = null }: SignupFormProps) {
  const t = useTranslations('Auth');
  const format = useFormatter();
  const router = useRouter();
  const message = useErrorMessage();
  const { send, captchaRequired, captchaState } = useAuthRequest();

  // Signing up from an invitation: the invitation opens again once the account exists.
  const [returnTo] = useState(() =>
    typeof window === 'undefined' ? null : invitationReturnFromHash(),
  );
  const [step, setStepValue] = useState<Step>(0);
  const [direction, setDirection] = useState<'forward' | 'back'>('forward');
  const setStep = (next: Step) => {
    setDirection(next < step ? 'back' : 'forward');
    setStepValue(next);
  };
  const [profile, shake] = useShake<HTMLFormElement>();
  const firstField = useRef<HTMLInputElement>(null);
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [dialCode, setDialCode] = useState(config.allowedDialCodes[0] ?? '');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  // Closed beta (step 15): an invitation code is needed to create an account.
  const closedBeta = config.betaMode === 'closed';
  const [inviteCode, setInviteCode] = useState('');
  const [terms, setTerms] = useState(false);
  const [missing, setMissing] = useState<{ name?: boolean; terms?: boolean; invite?: boolean }>({});
  const [resendAt, setResendAt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ClientError | null>(null);
  const [resent, setResent] = useState(false);
  const [me, setMe] = useState<SignupResponse | null>(null);

  // Errors about the invitation code show under its own field, the others under the number.
  const inviteError = error?.code.startsWith('invite_') ? error : null;
  const phoneError = inviteError ? null : error;
  const invite = closedBeta ? { inviteCode: inviteCode.trim() } : {};

  // Started with Google (or a sign-in with Google linked to no account): its name and address
  // prefill the form; the number, its SMS code and the invitation code are still asked for, and
  // the Google account is linked to the new one. The number comes first, with the focus.
  const [googleOutcome] = useGoogleOutcome();
  const [google, setGoogle] = useState<GooglePending | 'expired' | null>(null);
  useEffect(() => {
    if (googleOutcome !== 'signup') return;
    apiGet<GooglePending>('auth/google/pending')
      .then((pending) => {
        setGoogle(pending);
        setFirstName((value) => value || pending.firstName);
        setLastName((value) => value || pending.lastName);
        if (pending.email) setEmail((value) => value || pending.email!);
      })
      .catch(() => setGoogle('expired'));
  }, [googleOutcome]);
  const withGoogle = google !== null && google !== 'expired';
  const googleWho =
    withGoogle &&
    [`${google.firstName} ${google.lastName}`.trim(), google.email].filter(Boolean).join(' · ');

  const stepNames = [t('signup.stepProfile'), t('signup.stepVerify'), t('signup.stepReady')];

  const requestCode = async () => {
    setBusy(true);
    setError(null);
    const result = await send<{ resendAfter: number }>(
      'auth/otp',
      { phone, dialCode, purpose: 'signup', locale, ...invite },
      'otp',
    );
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      shake();
      return false;
    }
    setResendAt(Date.now() + result.data.resendAfter * 1000);
    if (step !== 1) setStep(1);
    return true;
  };

  // The first field of the profile has the focus: on arrival, when coming back to it, and on the
  // number once the Google account is known.
  useEffect(() => {
    if (step === 0) firstField.current?.focus();
  }, [step, withGoogle]);

  const onProfile = async (event: FormEvent) => {
    event.preventDefault();
    const next = {
      name: !firstName.trim() || !lastName.trim(),
      terms: !terms,
      invite: closedBeta && !inviteCode.trim(),
    };
    setMissing(next);
    if (next.name || next.terms || next.invite) {
      shake();
      return;
    }
    await requestCode();
  };

  const onCode = async (code: string) => {
    setBusy(true);
    setError(null);
    setResent(false);
    const result = await send<SignupResponse>(
      'auth/signup',
      {
        phone,
        dialCode,
        code,
        firstName,
        lastName,
        email: email.trim(),
        acceptTerms: true,
        locale,
        ...invite,
        ...(withGoogle ? { google: true } : {}),
      },
      'signup',
    );
    setBusy(false);
    if (!result.ok) {
      if (result.error.code === 'google_expired') setGoogle('expired');
      setError(result.error);
      // The code ran out or was withdrawn after the SMS: back to the form to type another one.
      if (result.error.code.startsWith('invite_')) setStep(0);
      return;
    }
    setMe(result.data);
    setStep(2);
  };

  const phoneField = (
    <PhoneField
      ref={withGoogle ? firstField : undefined}
      label={t('fields.phone')}
      dialCodeLabel={t('fields.dialCode')}
      dialCodes={config.allowedDialCodes}
      dialCode={dialCode}
      onDialCodeChange={setDialCode}
      placeholder={t('fields.phonePlaceholder')}
      help={t('login.codeHelp', { length: config.otpLength })}
      error={phoneError ? message(phoneError) : undefined}
      value={phone}
      onChange={(event) => setPhone(event.target.value)}
      required
    />
  );

  const legalLink = (href: '/terms' | '/privacy', chunks: ReactNode) => (
    <a href={getPathname({ href, locale })} target="_blank" rel="noopener">
      {chunks}
    </a>
  );

  return (
    <>
      <AuthHeading title={t('signup.title')} />
      <ProgressBar
        current={step + 1}
        total={3}
        label={t('signup.progress', { current: step + 1, total: 3 })}
        stepName={stepNames[step]}
      />
      <div key={step} className={direction === 'back' ? styles.slideBack : styles.slide}>
        {step === 0 && (
          <form ref={profile} onSubmit={onProfile} noValidate className={styles.form}>
            {withGoogle ? (
              <Alert tone="note">
                <strong>{t('google.oneMoreStep')}</strong>
                <span>
                  {googleWho ? t('google.signupAs', { who: googleWho }) : t('google.recognised')}
                </span>
                <span>{t('google.smsOnce')}</span>
                {/* A shared computer: the next person drops the Google account of the previous
                    one, which is then never linked. */}
                <Button
                  variant="ghost"
                  onClick={() => {
                    void apiPost('auth/google/pending/clear');
                    setGoogle(null);
                    setFirstName('');
                    setLastName('');
                    setEmail('');
                  }}
                >
                  {t('google.notMe')}
                </Button>
              </Alert>
            ) : google === 'expired' ? (
              <Alert tone="warning">{t('google.expired')}</Alert>
            ) : googleOutcome === 'cancelled' ? (
              <Alert tone="info">{t('google.cancelled')}</Alert>
            ) : googleOutcome === 'failed' ? (
              <Alert tone="error">{t('google.failed')}</Alert>
            ) : null}
            {config.google && !withGoogle && (
              <>
                <GoogleButton intent="signup" locale={locale} label={t('google.continue')} />
                <OrDivider label={t('google.or')} />
              </>
            )}
            <AuthCard>
              {withGoogle && phoneField}
              {closedBeta && (
                <TextField
                  ref={withGoogle ? undefined : firstField}
                  label={t('signup.inviteCode')}
                  help={t('signup.inviteHelp')}
                  autoComplete="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                  maxLength={32}
                  value={inviteCode}
                  onChange={(event) => setInviteCode(event.target.value)}
                  error={
                    inviteError
                      ? message(inviteError)
                      : missing.invite && !inviteCode.trim()
                        ? t('signup.inviteRequired')
                        : undefined
                  }
                  required
                />
              )}
              {closedBeta && (
                <p className={styles.muted}>
                  {t('signup.noInvite')}{' '}
                  <Link href="/waitlist" className={styles.inlineLink}>
                    {t('signup.requestAccess')}
                  </Link>
                </p>
              )}
              <div className={styles.row}>
                <TextField
                  ref={closedBeta || withGoogle ? undefined : firstField}
                  label={t('fields.firstName')}
                  autoComplete="given-name"
                  maxLength={60}
                  value={firstName}
                  onChange={(event) => setFirstName(event.target.value)}
                  error={missing.name && !firstName.trim() ? t('signup.nameRequired') : undefined}
                  required
                />
                <TextField
                  label={t('fields.lastName')}
                  autoComplete="family-name"
                  maxLength={60}
                  value={lastName}
                  onChange={(event) => setLastName(event.target.value)}
                  error={missing.name && !lastName.trim() ? t('signup.nameRequired') : undefined}
                  required
                />
              </div>
              {!withGoogle && phoneField}
              <TextField
                label={t('fields.email')}
                optionalLabel={t('fields.optional')}
                type="email"
                autoComplete="email"
                placeholder={t('fields.emailPlaceholder')}
                help={t('signup.emailHelp')}
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </AuthCard>
            <Checkbox
              checked={terms}
              onChange={(event) => setTerms(event.target.checked)}
              invalid={missing.terms && !terms}
              required
            >
              {t.rich('signup.terms', {
                terms: (chunks) => legalLink('/terms', chunks),
                privacy: (chunks) => legalLink('/privacy', chunks),
              })}
            </Checkbox>
            {missing.terms && !terms && <Alert tone="error">{t('signup.termsRequired')}</Alert>}
            {captchaRequired && <CaptchaNotice state={captchaState} />}
            <div className={styles.submitRow}>
              <Button type="submit" size="large" busy={busy} busyLabel={t('login.sendingCode')}>
                {t('signup.sendCode')}
              </Button>
              <span className={styles.muted}>{t('signup.free')}</span>
            </div>
          </form>
        )}

        {step === 1 && (
          <AuthCard>
            <p className={styles.text}>{t('signup.verifySubtitle')}</p>
            <CodeStep
              phone={formatPhone(normalizePhone(phone, dialCode) ?? `+${dialCode} ${phone}`)}
              length={config.otpLength}
              resendAt={resendAt}
              submitLabel={t('signup.create')}
              busyLabel={t('signup.creating')}
              busy={busy}
              error={error ? message(error) : undefined}
              notice={
                <>
                  {captchaRequired && <CaptchaNotice state={captchaState} />}
                  {resent && <Alert tone="success">{t('code.resent')}</Alert>}
                </>
              }
              onSubmit={onCode}
              onResend={async () => {
                setResent(false);
                if (await requestCode()) setResent(true);
              }}
              onChangeNumber={() => {
                setStep(0);
                setError(null);
              }}
            />
          </AuthCard>
        )}

        {step === 2 && me && (
          <AuthCard>
            <div className={styles.success} role="status">
              <span className={styles.successMark} aria-hidden="true">
                <Check size={28} strokeWidth={2.5} />
              </span>
              {me.existingAccount ? (
                // The number already had an account: signed in to it, nothing typed was applied.
                <div className={styles.successText}>
                  <strong className={styles.successTitle}>{t('signup.existingTitle')}</strong>
                  <span>{t('signup.existingText', { name: me.user.displayName })}</span>
                  {closedBeta && <span>{t('signup.existingInvite')}</span>}
                  {/* Never linked on the way: from "Mon compte", after an SMS code. */}
                  {withGoogle && <span>{t('google.existingNotLinked')}</span>}
                </div>
              ) : (
                <div className={styles.successText}>
                  <strong className={styles.successTitle}>{t('signup.readyTitle')}</strong>
                  <span>{t('signup.readyText', { name: me.user.displayName })}</span>
                </div>
              )}
            </div>
            {!me.existingAccount && me.welcomeOfferEndsAt && (
              // Revealed after the check: what the invitation code gave.
              <p className={styles.offerReveal}>
                <Gift size={20} strokeWidth={1.75} aria-hidden="true" />
                <span>
                  {t('signup.welcomeOffer', {
                    date: format.dateTime(new Date(me.welcomeOfferEndsAt), { dateStyle: 'long' }),
                  })}
                </span>
              </p>
            )}
            {!me.existingAccount && !me.welcomeOfferEndsAt && trialDays && (
              // No welcome offer out of the closed beta: the Standard trial, started by the user.
              <p className={styles.offerReveal}>
                <Gift size={20} strokeWidth={1.75} aria-hidden="true" />
                <span>
                  {t('signup.trialOffer', { days: trialDays })}{' '}
                  <Link href="/app/billing" className={styles.inlineLink}>
                    {t('signup.trialLink')}
                  </Link>
                </span>
              </p>
            )}
            {!me.existingAccount && me.user.email && (
              // The address Google had verified, kept unchanged: confirmed without a link.
              <p className={styles.text}>{t('signup.emailConfirmed', { email: me.user.email })}</p>
            )}
            {!me.existingAccount && me.user.pendingEmail && (
              <p className={styles.text}>
                {t('signup.emailSent', { email: me.user.pendingEmail })}
              </p>
            )}
            <div className={styles.successAction}>
              {returnTo ? (
                <ButtonLink
                  href={`${getPathname({ href: returnTo.split('#')[0]!, locale })}${returnTo.includes('#') ? `#${returnTo.split('#')[1]}` : ''}`}
                  size="large"
                  arrow
                >
                  {returnTo.startsWith('/app/templates/')
                    ? t('signup.openTemplate')
                    : t('signup.openInvitation')}
                </ButtonLink>
              ) : (
                <ButtonLink
                  href={getPathname({ href: me.currentSpaceId ? '/app' : '/spaces', locale })}
                  size="large"
                  arrow
                  onClick={(event) => {
                    event.preventDefault();
                    router.replace(me.currentSpaceId ? '/app' : '/spaces');
                    router.refresh();
                  }}
                >
                  {t('signup.open')}
                </ButtonLink>
              )}
            </div>
          </AuthCard>
        )}
      </div>
      {step < 2 && (
        <p className={styles.links}>
          <span>
            {t('signup.alreadyRegistered')}{' '}
            <Link href="/login" className={styles.inlineLink}>
              {t('signup.login')}
            </Link>
          </span>
        </p>
      )}
    </>
  );
}
