import type { ReactNode } from 'react';
import styles from './skeleton.module.css';

export interface SkeletonProps {
  /** Shape: a line of text, a title, a block (card, picture), a round avatar. */
  shape?: 'line' | 'title' | 'block' | 'circle';
  /** Share of the width for a line, e.g. "60%". */
  width?: 'full' | 'wide' | 'half' | 'short';
  /** Height of a block, in steps of the spacing scale. */
  size?: 'small' | 'medium' | 'large';
}

/**
 * A grey shape where content is coming, with a slow shimmer (opacity only; still with "reduce
 * motion"). Decorative: the page that holds skeletons says it is loading (SkeletonPage).
 */
export function Skeleton({ shape = 'line', width = 'full', size = 'medium' }: SkeletonProps) {
  return (
    <span
      className={[styles.skeleton, styles[shape], styles[width], shape === 'block' && styles[size]]
        .filter(Boolean)
        .join(' ')}
      aria-hidden="true"
    />
  );
}

/** A loading page: the label read by screen readers, and the skeletons that draw it. */
export function SkeletonPage({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className={styles.page} role="status" aria-busy="true">
      <span className={styles.srOnly}>{label}</span>
      {children}
    </div>
  );
}
