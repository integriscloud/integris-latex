'use client';

import { useId } from 'react';
import styles from './progress-bar.module.css';

export interface ProgressBarProps {
  /** Current step, from 1. */
  current: number;
  total: number;
  /** Visible text, also read by screen readers, e.g. "Étape 3 sur 10". */
  label: string;
  /** Name of the current step, shown after the label. */
  stepName?: string;
}

/**
 * Progress through a long form: "Étape 3 sur 10", the step's name, and a bar that glides to the
 * new step (a transform only; at once with "reduce motion"). The bar fills once the page reacts.
 */
export function ProgressBar({ current, total, label, stepName }: ProgressBarProps) {
  const id = useId();
  const share = total > 0 ? Math.min(1, Math.max(0, current / total)) : 0;
  return (
    <div className={styles.progress}>
      <p className={styles.text} id={id}>
        <span className={styles.label}>{label}</span>
        {stepName && <span className={styles.name}> · {stepName}</span>}
      </p>
      <div
        className={styles.bar}
        role="progressbar"
        aria-labelledby={id}
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={current}
      >
        <span
          className={styles.fill}
          // The share reaches the CSS as a variable (no inline style in the markup).
          ref={(fill) => fill?.style.setProperty('--share', String(share))}
        />
      </div>
    </div>
  );
}
