'use client';

import type { ImportResult, ProjectLimits, ProjectSummary, SkippedFile } from '@integris/shared';
import { Alert, Button, ButtonLink, FileDrop, Panel, Tabs, TextField } from '@integris/ui';
import { FileArchive, FilePlus, LayoutTemplate } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { type FormEvent, useState } from 'react';
import { getPathname, useRouter } from '../../i18n/navigation';
import { apiPost, apiUpload } from '../../lib/api-client';
import { formatBytes } from '../../lib/format';
import styles from './app.module.css';
import { useApiErrorMessage } from './use-api-error';

export type NewProjectTab = 'blank' | 'zip';

export interface NewProjectProps {
  tab: NewProjectTab;
  limits: ProjectLimits;
}

/**
 * "Nouveau projet": empty or imported from a ZIP archive; templates have their own gallery and
 * wizard (docs/spec.md, "Lot Perfectionnement V1"), linked from here (no mockup yet).
 */
export function NewProject({ tab: initialTab, limits }: NewProjectProps) {
  const t = useTranslations('NewProject');
  const locale = useLocale();
  const router = useRouter();
  const message = useApiErrorMessage(locale);
  const [tab, setTab] = useState<NewProjectTab>(initialTab);
  const [name, setName] = useState('');
  const [archive, setArchive] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<ImportResult | null>(null);

  const open = (id: string) => router.push(`/app/projects/${id}/edit`);

  const chooseArchive = (files: File[]) => {
    const file = files[0]!;
    setError(null);
    if (!file.name.toLowerCase().endsWith('.zip')) {
      setArchive(null);
      setError(t('zipOnly'));
      return;
    }
    if (file.size > limits.maxArchiveBytes) {
      setArchive(null);
      setError(message({ code: 'archive_too_large' }, limits));
      return;
    }
    setArchive(file);
    if (!name.trim()) setName(file.name.replace(/\.zip$/i, '').slice(0, 120));
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    setError(null);
    if (tab === 'zip') {
      if (!archive) {
        setBusy(false);
        setError(t('zipMissing'));
        return;
      }
      setProgress(0);
      const result = await apiUpload<ImportResult>(
        'POST',
        `projects/import?name=${encodeURIComponent(name.trim())}`,
        archive,
        'application/zip',
        setProgress,
      );
      setProgress(null);
      setBusy(false);
      if (!result.ok) {
        setError(message(result.error, limits));
        return;
      }
      if (result.data.skipped.length) setReport(result.data);
      else open(result.data.project.id);
      return;
    }
    const result = await apiPost<ProjectSummary>('projects', { name: name.trim() });
    setBusy(false);
    if (!result.ok) {
      setError(message(result.error, limits));
      return;
    }
    open(result.data.id);
  };

  if (report) {
    return (
      <Panel title={t('reportTitle')}>
        <Alert tone="success">{t('reportImported', { count: report.imported })}</Alert>
        <Alert tone="warning">
          {t('reportSkipped', { count: report.skippedCount })}
          <ul className={styles.report}>
            {report.skipped.map((file: SkippedFile) => (
              <li key={file.path}>
                <code>{file.path}</code> — {t(`skip.${file.reason}`)}
              </li>
            ))}
            {report.skippedCount > report.skipped.length && (
              <li>{t('reportMore', { count: report.skippedCount - report.skipped.length })}</li>
            )}
          </ul>
        </Alert>
        <div className={styles.row}>
          <ButtonLink
            href={getPathname({ href: `/app/projects/${report.project.id}/edit`, locale })}
          >
            {t('openProject')}
          </ButtonLink>
        </div>
      </Panel>
    );
  }

  const canSubmit = Boolean(name.trim()) && (tab === 'blank' || (tab === 'zip' && archive));

  return (
    <div className={styles.stack}>
      <Panel>
        <div className={styles.fromTemplate}>
          <LayoutTemplate size={24} strokeWidth={1.75} aria-hidden="true" />
          <p className={styles.muted}>{t('fromTemplate')}</p>
          <ButtonLink href={getPathname({ href: '/app/templates', locale })} variant="secondary">
            {t('fromTemplateAction')}
          </ButtonLink>
        </div>
      </Panel>
      <Panel>
        <Tabs
          label={t('tabsLabel')}
          idPrefix="new-project"
          value={tab}
          onChange={(id) => {
            setTab(id as NewProjectTab);
            setError(null);
          }}
          items={[
            { id: 'blank', label: t('tabs.blank'), icon: FilePlus },
            { id: 'zip', label: t('tabs.zip'), icon: FileArchive },
          ]}
        />
        <form
          className={styles.panelBody}
          role="tabpanel"
          id={`new-project-panel-${tab}`}
          aria-labelledby={`new-project-tab-${tab}`}
          onSubmit={submit}
        >
          <p className={styles.muted}>{t(`intro.${tab}`)}</p>

          {tab === 'zip' && (
            <div className={styles.stack}>
              <FileDrop
                label={archive ? archive.name : t('zipChoose')}
                hint={
                  archive
                    ? formatBytes(archive.size, locale)
                    : t('zipHint', {
                        max: formatBytes(limits.maxArchiveBytes, locale),
                        maxFile: formatBytes(limits.maxFileBytes, locale),
                      })
                }
                accept=".zip,application/zip"
                disabled={busy}
                onFiles={chooseArchive}
              />
              <p className={styles.muted}>
                {t('zipTypes', { extensions: limits.extensions.join(' ') })}
              </p>
            </div>
          )}

          <TextField
            label={t('name')}
            value={name}
            maxLength={120}
            required
            onChange={(event) => setName(event.target.value)}
          />

          {error && <Alert tone="error">{error}</Alert>}
          {progress !== null && (
            <p className={styles.progress} role="status">
              {progress < 1
                ? t('uploading', { percent: Math.round(progress * 100) })
                : t('extracting')}
            </p>
          )}
          <div className={styles.row}>
            <Button type="submit" busy={busy} disabled={!canSubmit}>
              {busy ? t('creating') : tab === 'zip' ? t('submitZip') : t('submit')}
            </Button>
          </div>
        </form>
      </Panel>
    </div>
  );
}
