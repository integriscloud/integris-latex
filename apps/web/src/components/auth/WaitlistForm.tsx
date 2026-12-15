'use client';

import {
  type AuthConfig,
  WAITLIST_FIRST_NAME_MAX,
  WAITLIST_INSTITUTION_MAX,
  WAITLIST_PROFILES,
  type WaitlistProfile,
} from '@integris/shared';
import {
  Alert,
  AuthCard,
  AuthHeading,
  AuthPageLayout,
  Button,
  ButtonLink,
  Checkbox,
  PhoneField,
  SelectField,
  TextField,
} from '@integris/ui';
import { useTranslations } from 'next-intl';
import { type FormEvent, type ReactNode, useState } from 'react';
import { getPathname } from '../../i18n/navigation';
import { apiPost, type ClientError } from '../../lib/api-client';
import styles from './auth-forms.module.css';
import { useErrorMessage } from './use-auth-request';

export interface WaitlistFormProps {
  config: AuthConfig;
  locale: 'fr' | 'en';
  brand: ReactNode;
  barEnd: ReactNode;
}

/**
 * "Demander un accès" of the closed beta: a number on the waiting list, nothing sent. The answer
 * is the same whether the number was already there or not.
 */
export function WaitlistForm({ config, locale, brand, barEnd }: WaitlistFormProps) {
  const t = useTranslations('Waitlist');
  const tf = useTranslations('Auth.fields');
  const message = useErrorMessage();
  const [dialCode, setDialCode] = useState(config.allowedDialCodes[0] ?? '');
  const [phone, setPhone] = useState('');
  const [firstName, setFirstName] = useState('');
  const [email, setEmail] = useState('');
  const [profile, setProfile] = useState<WaitlistProfile | ''>('');
  const [institution, setInstitution] = useState('');
  const [consent, setConsent] = useState(false);
  // Trap field, hidden from people (robots fill every field).
  const [website, setWebsite] = useState('');
  const [missing, setMissing] = useState({ phone: false, profile: false, consent: false });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ClientError | null>(null);
  const [done, setDone] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const next = { phone: !phone.trim(), profile: !profile, consent: !consent };
    setMissing(next);
    if (next.phone || next.profile || next.consent) return;
    setBusy(true);
    setError(null);
    const result = await apiPost('beta/waitlist', {
      phone,
      dialCode,
      firstName: firstName.trim(),
      email: email.trim(),
      profile,
      institution: institution.trim(),
      consent: true,
      locale,
      ...(website ? { website } : {}),
    });
    setBusy(false);
    if (!result.ok) return setError(result.error);
    setDone(true);
  };

  return (
    <AuthPageLayout brand={brand} barEnd={barEnd} narrow>
      <AuthHeading title={t('title')} subtitle={t('subtitle')} />
      {done ? (
        <AuthCard>
          <Alert tone="success">
            <strong>{t('doneTitle')}</strong>
            <span>{t('doneText')}</span>
          </Alert>
          <div>
            <ButtonLink href={getPathname({ href: '/', locale })} variant="secondary">
              {t('back')}
            </ButtonLink>
          </div>
        </AuthCard>
      ) : (
        <form onSubmit={submit} noValidate className={styles.form}>
          <AuthCard>
            <PhoneField
              label={tf('phone')}
              dialCodeLabel={tf('dialCode')}
              dialCodes={config.allowedDialCodes}
              dialCode={dialCode}
              onDialCodeChange={setDialCode}
              placeholder={tf('phonePlaceholder')}
              help={t('phoneHelp')}
              error={
                error
                  ? message(error)
                  : missing.phone && !phone.trim()
                    ? t('phoneRequired')
                    : undefined
              }
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              required
            />
            <TextField
              label={tf('firstName')}
              optionalLabel={tf('optional')}
              autoComplete="given-name"
              maxLength={WAITLIST_FIRST_NAME_MAX}
              value={firstName}
              onChange={(event) => setFirstName(event.target.value)}
            />
            <TextField
              label={tf('email')}
              optionalLabel={tf('optional')}
              type="email"
              autoComplete="email"
              placeholder={tf('emailPlaceholder')}
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
            <SelectField
              label={t('profile')}
              value={profile}
              onChange={(event) => setProfile(event.target.value as WaitlistProfile)}
              error={missing.profile && !profile ? t('profileRequired') : undefined}
              required
              options={[
                { value: '', label: t('profileChoose') },
                ...WAITLIST_PROFILES.map((value) => ({ value, label: t(`profiles.${value}`) })),
              ]}
            />
            <TextField
              label={t('institution')}
              optionalLabel={tf('optional')}
              autoComplete="organization"
              maxLength={WAITLIST_INSTITUTION_MAX}
              value={institution}
              onChange={(event) => setInstitution(event.target.value)}
            />
            <div className={styles.trap} aria-hidden="true">
              <label>
                {t('trap')}
                <input
                  type="text"
                  name="website"
                  tabIndex={-1}
                  autoComplete="off"
                  value={website}
                  onChange={(event) => setWebsite(event.target.value)}
                />
              </label>
            </div>
          </AuthCard>
          <Checkbox
            checked={consent}
            onChange={(event) => setConsent(event.target.checked)}
            invalid={missing.consent && !consent}
            required
          >
            {t.rich('consent', {
              privacy: (chunks) => (
                <a href={getPathname({ href: '/privacy', locale })} target="_blank" rel="noopener">
                  {chunks}
                </a>
              ),
            })}
          </Checkbox>
          {missing.consent && !consent && <Alert tone="error">{t('consentRequired')}</Alert>}
          <div className={styles.submitRow}>
            <Button type="submit" size="large" busy={busy}>
              {t('submit')}
            </Button>
            <span className={styles.muted}>{t('nothingSent')}</span>
          </div>
        </form>
      )}
    </AuthPageLayout>
  );
}
