'use client';

import type { AdminProblemReport } from '@integris/shared';
import { Alert, Badge, Button, Panel } from '@integris/ui';
import { CircleCheck } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import { useState } from 'react';
import { apiRequest, type ClientError } from '../../lib/api-client';
import { useAdminAction } from './admin-actions';
import styles from './admin.module.css';
import { useAdminErrorMessage } from './use-admin-error';

/** Problem reports sent from the app during the closed beta (docs/spec.md, step 15). */
export function ProblemReportsView({ initial }: { initial: AdminProblemReport[] }) {
  const t = useTranslations('Admin.problemReports');
  const format = useFormatter();
  const run = useAdminAction();
  const errorMessage = useAdminErrorMessage();
  const [reports, setReports] = useState(initial);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<ClientError | null>(null);

  const setStatus = async (report: AdminProblemReport) => {
    setBusy(report.id);
    setError(null);
    const result = await run(() =>
      apiRequest<AdminProblemReport[]>('PATCH', `admin/problem-reports/${report.id}`, {
        status: report.status === 'NEW' ? 'HANDLED' : 'NEW',
      }),
    );
    setBusy(null);
    if (!result.ok) return setError(result.error);
    setReports(result.data);
  };

  const open = reports.filter((report) => report.status === 'NEW').length;

  return (
    <div className={styles.stack}>
      {error && (
        <Alert tone="error">
          <p>{errorMessage(error)}</p>
        </Alert>
      )}
      <Panel title={t('listTitle', { count: reports.length, open })}>
        {reports.length ? (
          <ul className={styles.list}>
            {reports.map((report) => (
              <li key={report.id} className={styles.card}>
                <div className={styles.cardBody}>
                  <div className={styles.badges}>
                    <p className={styles.name}>{report.user.displayName}</p>
                    {report.status === 'HANDLED' ? (
                      <Badge tone="success" icon={CircleCheck}>
                        {t('handled')}
                      </Badge>
                    ) : (
                      <Badge tone="warning">{t('new')}</Badge>
                    )}
                  </div>
                  <p className={styles.muted}>
                    {t('meta', {
                      date: format.dateTime(new Date(report.createdAt), {
                        dateStyle: 'medium',
                        timeStyle: 'short',
                      }),
                      phone: report.user.phone ?? '—',
                      path: report.path,
                      locale: report.locale,
                      viewport: report.viewport,
                    })}
                  </p>
                  <p className={styles.message}>{report.message}</p>
                  <p className={styles.muted}>{t('browser', { userAgent: report.userAgent })}</p>
                </div>
                <Button
                  variant="secondary"
                  busy={busy === report.id}
                  onClick={() => void setStatus(report)}
                >
                  {report.status === 'NEW' ? t('markHandled') : t('reopen')}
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
