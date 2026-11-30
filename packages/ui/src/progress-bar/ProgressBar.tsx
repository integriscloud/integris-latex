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

/** Progress through a long form: "Étape 3 sur 10", the step's name, and a bar. */
export function ProgressBar({ current, total, label, stepName }: ProgressBarProps) {
  const id = useId();
  return (
    <div className={styles.progress}>
      <p className={styles.text} id={id}>
        <span className={styles.label}>{label}</span>
        {stepName && <span className={styles.name}> · {stepName}</span>}
      </p>
      <progress className={styles.bar} max={total} value={current} aria-labelledby={id} />
    </div>
  );
}
