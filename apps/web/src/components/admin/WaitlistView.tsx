'use client';

import {
  type AdminWaitlist,
  type AdminWaitlistEntry,
  type Locale,
  WAITLIST_PROFILES,
  type WaitlistProfile,
} from '@integris/shared';
import { Alert, Badge, Button, FilterChips, Panel, TextAreaField } from '@integris/ui';
import { CircleCheck } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import { useState } from 'react';
import { apiPost, apiRead, type ClientError } from '../../lib/api-client';
import { useAdminAction } from './admin-actions';
import styles from './admin.module.css';
import { useAdminErrorMessage } from './use-admin-error';

type Filter = WaitlistProfile | 'ALL';

/** Message templates of the invitation, in each language: {name}, {code}, {url}. */
export type InviteMessages = Record<Locale, { named: string; anonymous: string }>;

/** A CSV cell: quoted, and never read as a formula by a spreadsheet. */
const cell = (value: string) =>
  `"${(/^[=+\-@\t\r]/.test(value) ? `'${value}` : value).replace(/"/g, '""')}"`;

const CSV_COLUMNS = [
  'date',
  'telephone',
  'prenom',
  'email',
  'profil',
  'etablissement',
  'langue',
  'invite_le',
  'code',
] as const;

function toCsv(entries: AdminWaitlistEntry[]): string {
  const rows = entries.map((entry) =>
    [
      entry.createdAt,
      entry.phone,
      entry.firstName,
      entry.email ?? '',
      entry.profile,
      entry.institution,
      entry.locale,
      entry.invitedAt ?? '',
      entry.inviteCode ?? '',
    ]
      .map(cell)
      .join(';'),
  );
  // BOM: spreadsheets open the file as UTF-8 (accents of names and institutions).
  return `\uFEFF${[CSV_COLUMNS.join(';'), ...rows].join('\r\n')}\r\n`;
}

/** Waiting list of the closed beta: filter, CSV export, one-use invitation code per entry. */
export function WaitlistView({
  initial,
  messages,
}: {
  initial: AdminWaitlist;
  messages: InviteMessages;
}) {
  const t = useTranslations('Admin.waitlist');
  const tp = useTranslations('Waitlist.profiles');
  const format = useFormatter();
  const run = useAdminAction();
  const errorMessage = useAdminErrorMessage();
  const [filter, setFilter] = useState<Filter>('ALL');
  const [list, setList] = useState(initial);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<ClientError | null>(null);
  const [invited, setInvited] = useState<AdminWaitlistEntry | null>(null);

  const query = (value: Filter) => (value === 'ALL' ? '' : `?profile=${value}`);

  const choose = async (value: Filter) => {
    setFilter(value);
    setBusy('filter');
    setError(null);
    const result = await apiRead<AdminWaitlist>(`admin/waitlist${query(value)}`);
    setBusy(null);
    if (!result.ok) return setError(result.error);
    setList(result.data);
  };

  const exportCsv = async () => {
    setBusy('export');
    setError(null);
    const result = await run(() => apiRead<AdminWaitlist>(`admin/waitlist/export${query(filter)}`));
    setBusy(null);
    if (!result.ok) return setError(result.error);
    const url = URL.createObjectURL(
      new Blob([toCsv(result.data.entries)], { type: 'text/csv;charset=utf-8' }),
    );
    const link = document.createElement('a');
    link.href = url;
    link.download = `liste-attente-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const invite = async (entry: AdminWaitlistEntry) => {
    setBusy(entry.id);
    setError(null);
    const result = await run(() =>
      apiPost<AdminWaitlistEntry>(`admin/waitlist/${entry.id}/invite`),
    );
    setBusy(null);
    if (!result.ok) return setError(result.error);
    setList({
      ...list,
      entries: list.entries.map((row) => (row.id === entry.id ? result.data : row)),
    });
    setInvited(result.data);
  };

  const messageOf = (entry: AdminWaitlistEntry) => {
    const templates = messages[entry.locale];
    const url = `${window.location.origin}/${entry.locale}/signup`;
    return (entry.firstName ? templates.named : templates.anonymous)
      .replace('{name}', entry.firstName)
      .replace('{code}', entry.inviteCode ?? '')
      .replace('{url}', url);
  };

  return (
    <div className={styles.stack}>
      <FilterChips
        label={t('filter')}
        items={[
          { id: 'ALL' as Filter, label: t('all') },
          ...WAITLIST_PROFILES.map((id) => ({ id: id as Filter, label: tp(id) })),
        ]}
        value={filter}
        onChange={(value) => void choose(value)}
      />
      {error && (
        <Alert tone="error">
          <p>{errorMessage(error)}</p>
        </Alert>
      )}
      {invited?.inviteCode && (
        <Panel title={t('messageTitle')}>
          <div className={styles.form}>
            <Alert tone="success">
              <p>{t('invited', { code: invited.inviteCode })}</p>
            </Alert>
            <TextAreaField
              label={t('message')}
              help={t('messageHelp')}
              readOnly
              rows={4}
              value={messageOf(invited)}
              onFocus={(event) => event.currentTarget.select()}
            />
          </div>
        </Panel>
      )}
      <Panel title={t('listTitle', { count: list.total })}>
        <div className={styles.actions}>
          <Button variant="secondary" busy={busy === 'export'} onClick={() => void exportCsv()}>
            {t('export')}
          </Button>
        </div>
        {list.entries.length ? (
          <ul className={styles.list}>
            {list.entries.map((entry) => (
              <li key={entry.id} className={styles.card}>
                <div className={styles.cardBody}>
                  <div className={styles.badges}>
                    <p className={styles.name}>{entry.firstName || entry.phone}</p>
                    <Badge tone="neutral">{tp(entry.profile)}</Badge>
                    {entry.inviteCode && (
                      <Badge tone="success" icon={CircleCheck}>
                        {t('invitedBadge', { code: entry.inviteCode })}
                      </Badge>
                    )}
                  </div>
                  <p className={styles.muted}>
                    {[entry.phone, entry.email, entry.institution, entry.locale.toUpperCase()]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                  <p className={styles.muted}>
                    {t('since', {
                      date: format.dateTime(new Date(entry.createdAt), {
                        dateStyle: 'medium',
                        timeStyle: 'short',
                      }),
                    })}
                  </p>
                </div>
                <Button
                  variant="secondary"
                  busy={busy === entry.id}
                  onClick={() => void invite(entry)}
                >
                  {entry.inviteCode ? t('showMessage') : t('invite')}
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <p className={styles.muted}>{t('none')}</p>
        )}
        {list.total > list.entries.length && (
          <p className={styles.muted}>{t('more', { shown: list.entries.length })}</p>
        )}
      </Panel>
    </div>
  );
}
