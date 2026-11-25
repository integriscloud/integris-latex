'use client';

import type { TemplatePreviewProblem, TemplatePreviewState } from '@integris/shared';
import { Badge, IssueCard } from '@integris/ui';
import { CircleAlert, CircleCheck, Hourglass } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { useIssueText } from '../editor/issue-text';
import styles from './templates.module.css';

const code = (chunks: ReactNode) => <code>{chunks}</code>;
const DOCUMENTCLASS = '\\documentclass{…}';
const BEGIN = '\\begin{document}';

export interface TemplatePreviewStatusProps {
  state: TemplatePreviewState;
  problem: TemplatePreviewProblem | null;
  /** Unpublished: says that it can be published only once the preview is ready. */
  draft?: boolean;
}

/**
 * State of a template's previews for its managers (back-office, official templates): when they
 * failed, why and what to change in the archive (docs/spec.md, "Lot Perfectionnement V1").
 */
export function TemplatePreviewStatus({ state, problem, draft }: TemplatePreviewStatusProps) {
  const t = useTranslations('Templates');
  const issue = useIssueText();

  if (state === 'ready') {
    return (
      <Badge tone="success" icon={CircleCheck}>
        {t('preview.ready')}
      </Badge>
    );
  }
  if (state === 'pending') {
    return (
      <div className={styles.problem}>
        <Badge tone="neutral" icon={Hourglass}>
          {t('preview.pending')}
        </Badge>
        {draft && <p className={styles.problemText}>{t('preview.publishWhenReady')}</p>}
      </div>
    );
  }

  const error = problem?.error ?? 'internal';
  const detail = problem?.detail ?? null;
  const file = detail?.mainFile ?? 'main.tex';

  const explanation = (): ReactNode => {
    switch (error) {
      case 'no_main_file': {
        const shown = (detail?.files ?? []).join(', ');
        const more = (detail?.fileCount ?? 0) - (detail?.files.length ?? 0);
        return t.rich('previewProblem.no_main_file', {
          code,
          count: detail?.fileCount ?? 0,
          files: more > 0 ? t('previewProblem.moreFiles', { files: shown, count: more }) : shown,
        });
      }
      case 'invalid_archive':
        return t('previewProblem.invalid_archive', {
          reason: t(`previewProblem.archive.${detail?.archiveError ?? 'archive_invalid'}`),
        });
      case 'compile_error':
        return t.rich('previewProblem.compile_error', {
          code,
          file,
          count: detail?.issues.length || 1,
        });
      case 'no_pdf':
        return t.rich('previewProblem.no_pdf', {
          code,
          file,
          documentclass: DOCUMENTCLASS,
          begin: BEGIN,
        });
      default:
        return t(`previewProblem.${error}`);
    }
  };

  const fix =
    error === 'no_main_file'
      ? t.rich('previewProblem.fixMain', { code, documentclass: DOCUMENTCLASS })
      : error === 'empty_archive' || error === 'invalid_archive'
        ? t('previewProblem.fixArchive')
        : error === 'compile_error' || error === 'no_pdf'
          ? t('previewProblem.fixCompile')
          : null;

  return (
    <div className={styles.problem}>
      <Badge tone="danger" icon={CircleAlert}>
        {t('preview.failed')}
      </Badge>
      <section className={styles.problemBody} aria-label={t('previewProblem.title')}>
        {detail?.language && (
          <p className={styles.problemText}>
            {t.rich('previewProblem.variant', {
              code,
              language: t(`languages.${detail.language}`),
              folder: `${detail.language}/`,
            })}
          </p>
        )}
        <p className={styles.problemText}>{explanation()}</p>
        {error === 'compile_error' &&
          detail?.issues.map((item, index) => (
            <IssueCard key={`${item.id}-${index}`} severity="error" title={issue.title(item)}>
              {issue.text(item)}
              {item.line
                ? ` (${t('previewProblem.location', { file: item.file ?? file, line: item.line })})`
                : null}
            </IssueCard>
          ))}
        {fix && <p className={styles.problemText}>{fix}</p>}
        {draft && <p className={styles.problemText}>{t('preview.draftWhileFailed')}</p>}
      </section>
    </div>
  );
}
