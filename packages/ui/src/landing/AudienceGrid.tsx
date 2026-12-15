import type { ReactNode } from 'react';
import reveal from './reveal.module.css';
import styles from './audience-grid.module.css';

export interface AudienceGridProps {
  items: readonly { icon: ReactNode; title: string; text: string }[];
}

/** "For whom": one card per audience, tilting a little under the mouse on computers. */
export function AudienceGrid({ items }: AudienceGridProps) {
  return (
    <ul className={styles.grid}>
      {items.map((item) => (
        <li key={item.title} className={`${styles.card} ${reveal.item}`} data-reveal>
          <span className={styles.icon}>{item.icon}</span>
          <h3 className={styles.title}>{item.title}</h3>
          <p className={styles.text}>{item.text}</p>
        </li>
      ))}
    </ul>
  );
}
