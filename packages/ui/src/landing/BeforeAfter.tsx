import { CircleCheck, CircleX } from 'lucide-react';
import { Container } from '../container/Container';
import styles from './before-after.module.css';
import reveal from './reveal.module.css';

export interface BeforeAfterProps {
  id?: string;
  eyebrow?: string;
  title: string;
  before: { label: string; items: readonly string[] };
  after: { label: string; items: readonly string[] };
}

/**
 * "Before / after": crooked cards that drift apart as the section scrolls into view, and tidy
 * cards that settle in line. Without motion, both columns simply show.
 */
export function BeforeAfter({ id, eyebrow, title, before, after }: BeforeAfterProps) {
  const headingId = id ? `${id}-title` : undefined;
  return (
    <section id={id} aria-labelledby={headingId} className={styles.section}>
      <Container>
        <div className={`${styles.heading} ${reveal.item}`} data-reveal>
          {eyebrow && <p className={styles.eyebrow}>{eyebrow}</p>}
          <h2 id={headingId} className={styles.title}>
            {title}
          </h2>
        </div>
        <div className={styles.columns}>
          <div className={`${styles.column} ${styles.before}`} data-reveal data-scatter>
            <h3 className={styles.label}>{before.label}</h3>
            <ul className={styles.cards}>
              {before.items.map((item) => (
                <li key={item} className={styles.card}>
                  <CircleX
                    size={20}
                    strokeWidth={1.75}
                    aria-hidden="true"
                    className={styles.icon}
                  />
                  {item}
                </li>
              ))}
            </ul>
          </div>
          <div className={`${styles.column} ${styles.after}`} data-reveal>
            <h3 className={styles.label}>{after.label}</h3>
            <ul className={styles.cards}>
              {after.items.map((item) => (
                <li key={item} className={styles.card}>
                  <CircleCheck
                    size={20}
                    strokeWidth={1.75}
                    aria-hidden="true"
                    className={styles.icon}
                  />
                  {item}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </Container>
    </section>
  );
}
