import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import styles from './empty-state.module.css';

export interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  text?: string;
  action?: ReactNode;
}

/**
 * Empty list: what is missing and what to do. A small drawing (decorative): two sheets of paper
 * behind the icon, a gold dot; it rises in once, and the sheets fan out under the pointer.
 */
export function EmptyState({ icon: Icon, title, text, action }: EmptyStateProps) {
  return (
    <div className={styles.empty}>
      <span className={styles.art} aria-hidden="true">
        <span className={styles.sheet} />
        <span className={styles.sheet} />
        <span className={styles.icon}>
          <Icon size={28} strokeWidth={1.75} />
        </span>
        <span className={styles.dot} />
      </span>
      <p className={styles.title}>{title}</p>
      {text && <p className={styles.text}>{text}</p>}
      {action}
    </div>
  );
}
