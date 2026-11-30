'use client';

import type { AdminBetaInvitation } from '@integris/shared';
import { Alert, Badge, Button, Panel, TextField } from '@integris/ui';
import { CircleCheck } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import { type FormEvent, useState } from 'react';
import { apiPost, apiRequest, type ClientError } from '../../lib/api-client';
import { useAdminAction } from './admin-actions';
import styles from './admin.module.css';
import { useAdminErrorMessage } from './use-admin-error';

/** End of the chosen day (UTC) from a `yyyy-mm-dd` field. */
const endOfDay = (day: string) => (day ? new Date(`${day}T23:59:59Z`).toISOString() : null);

/** Invitation codes of the closed beta: ceiling, end date, note (docs/spec.md, step 15). */
export function BetaInvitationsView({ initial }: { initial: AdminBetaInvitation[] }) {
  const t = useTranslations('Admin.betaInvitations');
  const format = useFormatter();
  const run = useAdminAction();
  const errorMessage = useAdminErrorMessage();
  const [invitations, setInvitations] = useState(initial);
  const [code, setCode] = useState('');
  const [max, setMax] = useState('');
  const [until, setUntil] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<ClientError | null>(null);
  const [created, setCreated] = useState(false);

  const create = async (event: FormEvent) => {
    event.preventDefault();
    setBusy('create');
    setError(null);
    setCreated(false);
    const result = await run(() =>
      apiPost<AdminBetaInvitation[]>('admin/beta-invitations', {
        code,
        maxUses: max ? Number(max) : null,
        validUntil: endOfDay(until),
        note: note.trim(),
      }),
    );
    setBusy(null);
    if (!result.ok) return setError(result.error);
    setInvitations(result.data);
    setCode('');
    setMax('');
    setUntil('');
    setNote('');
    setCreated(true);
  };

  const toggle = async (invitation: AdminBetaInvitation) => {
    setBusy(invitation.id);
    setError(null);
    const result = await run(() =>
      apiRequest<AdminBetaInvitation[]>('PATCH', `admin/beta-invitations/${invitation.id}`, {
        isActive: !invitation.isActive,
      }),
    );
    setBusy(null);
    if (!result.ok) return setError(result.error);
    setInvitations(result.data);
  };

  return (
    <div className={styles.stack}>
      <Panel title={t('createTitle')}>
        <form className={styles.form} onSubmit={create}>
          <div className={styles.fields}>
            <TextField
              label={t('code')}
              help={t('codeHelp')}
              value={code}
              pattern="[A-Za-z0-9\-]{3,32}"
              maxLength={32}
              required
              onChange={(event) => setCode(event.target.value.toUpperCase())}
            />
            <TextField
              label={t('max')}
              help={t('optionalHelp')}
              inputMode="numeric"
              pattern="[0-9]*"
              value={max}
              onChange={(event) => setMax(event.target.value.trim())}
            />
            <TextField
              label={t('until')}
              help={t('optionalHelp')}
              type="date"
              value={until}
              onChange={(event) => setUntil(event.target.value)}
            />
            <TextField
              label={t('note')}
              help={t('noteHelp')}
              maxLength={200}
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />
          </div>
          {error && (
            <Alert tone="error">
              <p>{errorMessage(error)}</p>
            </Alert>
          )}
          {created && (
            <Alert tone="success">
              <p>{t('created')}</p>
            </Alert>
          )}
          <div className={styles.actions}>
            <Button type="submit" busy={busy === 'create'}>
              {t('create')}
            </Button>
          </div>
        </form>
      </Panel>
      <Panel title={t('listTitle', { count: invitations.length })}>
        {invitations.length ? (
          <ul className={styles.list}>
            {invitations.map((invitation) => (
              <li key={invitation.id} className={styles.card}>
                <div className={styles.cardBody}>
                  <div className={styles.badges}>
                    <p className={styles.name}>{invitation.code}</p>
                    {invitation.isActive ? (
                      <Badge tone="success" icon={CircleCheck}>
                        {t('active')}
                      </Badge>
                    ) : (
                      <Badge tone="neutral">{t('inactive')}</Badge>
                    )}
                  </div>
                  <p className={styles.muted}>
                    {t('summary', {
                      used: invitation.useCount,
                      max: invitation.maxUses ?? -1,
                    })}
                    {invitation.validUntil &&
                      t('untilDate', {
                        date: format.dateTime(new Date(invitation.validUntil), {
                          dateStyle: 'medium',
                        }),
                      })}
                  </p>
                  {invitation.note && <p className={styles.muted}>{invitation.note}</p>}
                </div>
                <Button
                  variant="secondary"
                  busy={busy === invitation.id}
                  onClick={() => void toggle(invitation)}
                >
                  {invitation.isActive ? t('deactivate') : t('activate')}
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <p className={styles.muted}>{t('none')}</p>
        )}
      </Panel>
    </div>
  );
}
