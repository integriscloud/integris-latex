import type { ReactNode } from 'react';
import { TemplatePreview } from './TemplatePreview';
import styles from './template-gallery.module.css';

export interface TemplateGalleryCardProps {
  href: string;
  title: string;
  /** Type of the template, e.g. "Mémoire". */
  category: string;
  description?: string | null;
  previewSrc?: string | null;
  previewAlt: string;
  /** Slides and posters: a landscape card. */
  previewLandscape?: boolean;
  /** Languages, Signature, official template… */
  badges?: ReactNode;
}

/** A template of the gallery: its first page, name and type; the whole card opens it. */
export function TemplateGalleryCard({
  href,
  title,
  category,
  description,
  previewSrc,
  previewAlt,
  previewLandscape,
  badges,
}: TemplateGalleryCardProps) {
  return (
    <article className={styles.card}>
      <TemplatePreview src={previewSrc} alt={previewAlt} landscape={previewLandscape} />
      <div className={styles.body}>
        <p className={styles.category}>{category}</p>
        <h3 className={styles.title}>
          <a className={styles.link} href={href}>
            {title}
          </a>
        </h3>
        {description && <p className={styles.description}>{description}</p>}
        {badges && <div className={styles.badges}>{badges}</div>}
      </div>
    </article>
  );
}

/** Grid of template cards: one column on phones, up to four on wide screens. */
export function TemplateGalleryGrid({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section className={styles.grid} aria-label={label}>
      {children}
    </section>
  );
}
