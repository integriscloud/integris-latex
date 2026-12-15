import type { ReactNode } from 'react';
import { Container } from '../container/Container';
import styles from './final-cta.module.css';

/** Last call to action of the home page: deep green, a soft light drifting slowly behind. */
export function FinalCta({ title, action }: { title: string; action: ReactNode }) {
  return (
    <section className={styles.band} aria-labelledby="final-cta-title">
      <div className={styles.glow} aria-hidden="true" />
      <Container className={styles.inner}>
        <h2 id="final-cta-title" className={styles.title}>
          {title}
        </h2>
        <div className={styles.action}>{action}</div>
      </Container>
    </section>
  );
}
