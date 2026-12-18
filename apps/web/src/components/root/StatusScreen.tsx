import { Logo } from '@integris/ui';
import type { ReactNode } from 'react';
import styles from './status-screen.module.css';

/**
 * A page that replaces the expected one (not found, error): the logo, a LaTeX-like mark ("??",
 * the undefined reference of a document), the title, a short explanation and the useful ways
 * back. Rises in briefly; still with "reduce motion".
 */
export function StatusScreen({
  productName,
  home,
  code,
  title,
  text,
  detail,
  actions,
}: {
  productName: string;
  home: string;
  /** Shown big, e.g. "404". */
  code: string;
  title: string;
  text: string;
  /** Small print under the text, e.g. the reference of an error for the support. */
  detail?: ReactNode;
  actions: ReactNode;
}) {
  return (
    <main className={styles.screen}>
      <div className={styles.brand}>
        <Logo name={productName} href={home} />
      </div>
      <div className={styles.body}>
        <p className={styles.mark} aria-hidden="true">
          <span className={styles.command}>\ref</span>
          <span className={styles.brace}>{'{'}</span>
          <span className={styles.code}>{code}</span>
          <span className={styles.brace}>{'}'}</span>
          <span className={styles.arrow}>→</span>
          <span className={styles.unknown}>??</span>
        </p>
        <h1 className={styles.title}>{title}</h1>
        <p className={styles.text}>{text}</p>
        {detail && <p className={styles.detail}>{detail}</p>}
        <div className={styles.actions}>{actions}</div>
      </div>
    </main>
  );
}
