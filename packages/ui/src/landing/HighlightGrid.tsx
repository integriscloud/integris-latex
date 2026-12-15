import type { ReactNode } from 'react';
import { CountUp } from './CountUp';
import styles from './highlight-grid.module.css';
import reveal from './reveal.module.css';

export interface Highlight {
  icon: ReactNode;
  /** A true number read from the database or the code (counted up when shown), or none. */
  value?: number;
  title: string;
  text: string;
}

/** Strengths of the product: a pictogram, or a real number counted up, a title and a line. */
export function HighlightGrid({ items }: { items: readonly Highlight[] }) {
  return (
    <ul className={styles.grid}>
      {items.map((item) => (
        <li key={item.title} className={`${styles.item} ${reveal.item}`} data-reveal>
          {item.value !== undefined ? (
            <CountUp className={styles.value} value={item.value} />
          ) : (
            <span className={styles.icon}>{item.icon}</span>
          )}
          <h3 className={styles.title}>{item.title}</h3>
          <p className={styles.text}>{item.text}</p>
        </li>
      ))}
    </ul>
  );
}
