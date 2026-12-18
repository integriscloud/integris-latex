import { Check } from 'lucide-react';
import styles from './success-burst.module.css';

/**
 * A discreet celebration where the button that created something was: a check that pops, a few
 * gold sparks around it, and the text ("Projet créé"), announced to screen readers. Transform
 * and opacity only; still with "reduce motion".
 */
export function SuccessBurst({ label }: { label: string }) {
  return (
    <span className={styles.burst} role="status">
      <span className={styles.mark} aria-hidden="true">
        {[1, 2, 3, 4, 5, 6, 7, 8].map((spark) => (
          <i key={spark} className={styles.spark} />
        ))}
        <span className={styles.check}>
          <Check size={20} strokeWidth={2.5} />
        </span>
      </span>
      <span className={styles.label}>{label}</span>
    </span>
  );
}
