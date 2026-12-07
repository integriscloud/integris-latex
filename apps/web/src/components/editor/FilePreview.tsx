'use client';

import type { FilePreview as FilePreviewLink } from '@integris/shared';
import { Alert, Button, EmptyState } from '@integris/ui';
import { FileImage } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { apiRead } from '../../lib/api-client';
import { formatBytes } from '../../lib/format';
import styles from './editor.module.css';
import { PdfViewer } from './PdfViewer';

export interface FilePreviewProps {
  projectId: string;
  file: { id: string; path: string; sizeBytes: number };
}

/** Points to millimetres (a PDF page). */
const MM_PER_POINT = 25.4 / 72;

/**
 * Preview of a file that is not edited as text (docs/spec.md, "Éditeur : onglets et affichage"):
 * an image or a PDF of the project, shown from the files domain by a short signed link, with its
 * name, dimensions and size. Other files (.eps…) show their name and size only: they appear in
 * the compiled PDF.
 */
export function FilePreview({ projectId, file }: FilePreviewProps) {
  const t = useTranslations('Editor.preview');
  const tPdf = useTranslations('Editor.pdfViewer');
  const locale = useLocale();
  const [link, setLink] = useState<FilePreviewLink | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [dimensions, setDimensions] = useState<string | null>(null);
  const name = file.path.slice(file.path.lastIndexOf('/') + 1);

  useEffect(() => {
    let cancelled = false;
    void apiRead<FilePreviewLink>(`projects/${projectId}/files/${file.id}/preview`).then(
      (result) => {
        if (cancelled) return;
        setLink(result.ok ? result.data : null);
        setFailed(!result.ok);
        setDimensions(null);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [projectId, file.id, attempt]);

  const facts = (
    <dl className={styles.previewFacts}>
      <div>
        <dt>{t('name')}</dt>
        <dd>{file.path}</dd>
      </div>
      {dimensions && (
        <div>
          <dt>{t('dimensions')}</dt>
          <dd>{dimensions}</dd>
        </div>
      )}
      <div>
        <dt>{t('size')}</dt>
        <dd>{formatBytes(file.sizeBytes, locale)}</dd>
      </div>
    </dl>
  );

  return (
    <div className={styles.preview}>
      {facts}
      <div className={styles.previewBody}>
        {failed ? (
          <div className={styles.padded}>
            <Alert tone="error">{t('failed')}</Alert>
            <Button variant="secondary" onClick={() => setAttempt((value) => value + 1)}>
              {t('retry')}
            </Button>
          </div>
        ) : !link ? (
          <p className={styles.loading} role="status">
            {t('loading')}
          </p>
        ) : link.kind === 'image' && link.url ? (
          <div className={styles.previewImage}>
            {/* A signed link of the files domain: never optimized by Next.js. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={link.url}
              alt={t('imageAlt', { name })}
              onLoad={(event) =>
                setDimensions(
                  t('pixels', {
                    width: event.currentTarget.naturalWidth,
                    height: event.currentTarget.naturalHeight,
                  }),
                )
              }
              onError={() => setFailed(true)}
            />
          </div>
        ) : link.kind === 'pdf' && link.url ? (
          <PdfViewer
            documentKey={`file-${file.id}-${attempt}`}
            url={link.url}
            highlight={null}
            onLoaded={(pages, first) =>
              setDimensions(
                t('pages', {
                  count: pages,
                  width: Math.round(first.width * MM_PER_POINT),
                  height: Math.round(first.height * MM_PER_POINT),
                }),
              )
            }
            labels={{
              toolbar: tPdf('toolbar'),
              previous: tPdf('previous'),
              next: tPdf('next'),
              page: (page, pages) => tPdf('page', { page, pages }),
              pageLabel: (page) => tPdf('pageLabel', { page }),
              zoomIn: tPdf('zoomIn'),
              zoomOut: tPdf('zoomOut'),
              fit: tPdf('fit'),
              download: tPdf('download'),
              loading: tPdf('loading'),
              failed: tPdf('failed'),
              retry: t('retry'),
            }}
          />
        ) : (
          <EmptyState icon={FileImage} title={t('none')} text={t('noneHint')} />
        )}
      </div>
    </div>
  );
}
