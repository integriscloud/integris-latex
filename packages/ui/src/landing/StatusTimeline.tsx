import { Check } from 'lucide-react';
import styles from './status-timeline.module.css';

export interface StatusTimelineProps {
  /** Accessible name of the list (e.g. "Statuses of a submission"). */
  label: string;
  statuses: readonly string[];
}

/**
 * The statuses of a submission, in order, drawn as a line that fills in when it comes into view
 * (each step a little after the previous one). The last one is the goal: validated.
 */
export function StatusTimeline({ label, statuses }: StatusTimelineProps) {
  return (
    <ol className={styles.line} aria-label={label} data-reveal>
      {statuses.map((status, index) => (
        <li key={status} className={styles.step} data-step={index + 1}>
          <span className={styles.dot} aria-hidden="true">
            {index === statuses.length - 1 ? <Check size={18} strokeWidth={2} /> : index + 1}
          </span>
          <span className={styles.name}>{status}</span>
        </li>
      ))}
    </ol>
  );
}
