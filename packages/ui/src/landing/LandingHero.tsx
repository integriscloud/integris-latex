import type { ReactNode } from 'react';
import { Container } from '../container/Container';
import styles from './landing-hero.module.css';

export interface LandingHeroProps {
  eyebrow: string;
  /** Page title (h1). */
  title: ReactNode;
  lead: string;
  /** Main and secondary buttons. */
  actions: ReactNode;
  /** A few short reassurances, each with its icon. */
  points: readonly { icon: ReactNode; label: string }[];
  /** Shown on the right from 960 px, under the text from 600 px, hidden on phones. */
  visual?: ReactNode;
}

/** Decorative LaTeX symbols of the background (hidden from screen readers). */
const SYMBOLS = ['∑', '∫', '\\section', '{ }', 'π', '\\begin', '√x', '∂'] as const;

/**
 * Hero of the home page: text on the left (title, lead, actions, reassurances), the product on
 * the right, a few LaTeX symbols drifting slowly behind (LandingMotion moves them on computers
 * only). The title is never faded in: it is the largest text of the first screen.
 */
export function LandingHero({ eyebrow, title, lead, actions, points, visual }: LandingHeroProps) {
  return (
    <section className={styles.hero} data-hero>
      <div className={styles.symbols} aria-hidden="true" data-parallax>
        {SYMBOLS.map((symbol, index) => (
          <span key={symbol} className={styles.symbol} data-depth={(index % 3) + 1}>
            {symbol}
          </span>
        ))}
      </div>
      <Container className={styles.grid}>
        <div className={styles.text}>
          <p className={styles.eyebrow}>{eyebrow}</p>
          <h1 className={styles.title}>{title}</h1>
          <p className={styles.lead}>{lead}</p>
          <div className={styles.actions}>{actions}</div>
          <ul className={styles.points}>
            {points.map((point) => (
              <li key={point.label} className={styles.point}>
                <span className={styles.pointIcon}>{point.icon}</span>
                {point.label}
              </li>
            ))}
          </ul>
        </div>
        {visual && <div className={styles.visual}>{visual}</div>}
      </Container>
    </section>
  );
}
