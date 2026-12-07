'use client';

import type { Compilation, CompileIssue } from '@integris/shared';
import { Alert, Badge, Button, Dialog, IconButton, IssueCard } from '@integris/ui';
import { CircleCheck, FileText, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { loadLog } from '../../lib/compile/api';
import styles from './editor.module.css';
import { useIssueText } from './issue-text';

/** Issues shown in the panel (docs/spec.md: the first 1 to 3 errors). */
const SHOWN = 3;

/** The issues to show: errors first, warnings only when there is no error. */
export function shownIssues(compilation: Compilation): CompileIssue[] {
  const errors = compilation.issues.filter((issue) => issue.severity === 'error');
  return (errors.length ? errors : compilation.issues).slice(0, SHOWN);
}

export interface CompileResultProps {
  projectId: string;
  compilation: Compilation;
  /** Opens a project file at a line; false when the file is not in the project. */
  onOpen: (path: string, line: number) => boolean;
  /** Hides the panel until the next compilation ends. */
  onClose: () => void;
}

/** Outcome of a compilation: a message, the counts, the first translated issues, the raw log. */
export function CompileResult({ projectId, compilation, onOpen, onClose }: CompileResultProps) {
  const t = useTranslations('Editor');
  const issue = useIssueText();
  const [log, setLog] = useState<string | null>(null);
  const [logOpen, setLogOpen] = useState(false);

  const openLog = async () => {
    setLogOpen(true);
    setLog(null);
    const result = await loadLog(projectId, compilation.id);
    setLog(result.ok ? result.data : t('pdfViewer.failed'));
  };

  const { outcome } = compilation;
  const shown = shownIssues(compilation);
  const hidden = compilation.errorCount + compilation.warningCount - shown.length;
  const seconds = Math.round((compilation.durationMs ?? 0) / 100) / 10;

  return (
    <section className={styles.compileResult} aria-label={t('issuesTitle')}>
      <div className={styles.resultHead}>
        {outcome === 'success' ? (
          <p className={styles.success} role="status">
            <CircleCheck size={16} strokeWidth={1.75} aria-hidden="true" />
            {t('compileSucceeded', { seconds })}
          </p>
        ) : (
          outcome && (
            <Alert tone={outcome === 'tex_errors' ? 'warning' : 'error'}>
              {outcome === 'timeout' && compilation.maxSeconds === null
                ? t('outcomeTimeoutOther')
                : t(`outcome.${outcome}`, { seconds: compilation.maxSeconds ?? 0 })}
            </Alert>
          )
        )}
        <IconButton icon={X} label={t('hideIssues')} onClick={onClose} />
      </div>
      <div className={styles.resultBar}>
        {compilation.errorCount > 0 && (
          <Badge tone="danger">{t('issuesErrors', { count: compilation.errorCount })}</Badge>
        )}
        {compilation.warningCount > 0 && (
          <Badge tone="warning">{t('issuesWarnings', { count: compilation.warningCount })}</Badge>
        )}
        {compilation.log && (
          <Button variant="secondary" onClick={() => void openLog()}>
            <FileText size={18} strokeWidth={1.75} aria-hidden="true" />
            {t('rawLog')}
          </Button>
        )}
      </div>
      {shown.map((item, index) => (
        <IssueCard
          key={`${item.id}-${index}`}
          severity={item.severity}
          title={issue.title(item)}
          location={
            item.file && item.line
              ? {
                  label: t('issueLocation', { file: item.file, line: item.line }),
                  onOpen: () => onOpen(item.file!, item.line!),
                }
              : undefined
          }
        >
          {issue.text(item)}
          {!item.file && item.line ? ` (${t('issueLine', { line: item.line })})` : null}
        </IssueCard>
      ))}
      {hidden > 0 && <p className={styles.resultMore}>{t('issuesMore', { count: hidden })}</p>}
      <Dialog
        open={logOpen}
        title={t('rawLogTitle')}
        closeLabel={t('close')}
        onClose={() => setLogOpen(false)}
        actions={
          <Button variant="secondary" onClick={() => setLogOpen(false)}>
            {t('close')}
          </Button>
        }
      >
        {log === null ? (
          <p role="status">{t('rawLogLoading')}</p>
        ) : (
          <pre className={styles.log}>{log}</pre>
        )}
      </Dialog>
    </section>
  );
}
