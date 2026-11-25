import { FileText } from 'lucide-react';
import styles from './template-gallery.module.css';

export interface TemplatePreviewProps {
  /** Image of the first page (signed link of the files domain); a neutral page without it. */
  src?: string | null;
  /** Text alternative of the image, e.g. "First page of the template Master's thesis". */
  alt: string;
  size?: 'card' | 'large';
  /** Landscape page (slides, posters): a 16:9 frame instead of A4. */
  landscape?: boolean;
}

/** A page of a template on a sheet of paper (A4 or 16:9 frame, any page shape fits inside). */
export function TemplatePreview({ src, alt, size = 'card', landscape }: TemplatePreviewProps) {
  return (
    <span
      className={[
        styles.sheet,
        landscape && styles.sheetLandscape,
        size === 'large' && styles.sheetLarge,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {src ? (
        // A signed image of another origin: next/image is not used in this package.
        // eslint-disable-next-line @next/next/no-img-element
        <img className={styles.image} src={src} alt={alt} loading="lazy" decoding="async" />
      ) : (
        <span className={styles.placeholder} role="img" aria-label={alt}>
          <FileText size={size === 'large' ? 48 : 32} strokeWidth={1.75} aria-hidden="true" />
        </span>
      )}
    </span>
  );
}
