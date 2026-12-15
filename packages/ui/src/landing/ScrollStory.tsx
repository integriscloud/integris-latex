import type { ReactNode } from 'react';
import { Container } from '../container/Container';
import reveal from './reveal.module.css';
import styles from './scroll-story.module.css';

export interface StoryStep {
  title: string;
  text: string;
  /** Screenshot of the step (a picture with fixed dimensions). */
  media: ReactNode;
}

export interface ScrollStoryProps {
  id?: string;
  eyebrow?: string;
  title: string;
  /** Accessible name of the list of steps on the left (e.g. "The four steps"). */
  stepsLabel: string;
  steps: readonly StoryStep[];
}

/**
 * Steps told while scrolling: from 960 px, the left column (title and the list of steps, the
 * current one highlighted by LandingMotion) stays in place while the steps and their screenshots
 * scroll on the right. On phones, a plain list.
 */
export function ScrollStory({ id, eyebrow, title, stepsLabel, steps }: ScrollStoryProps) {
  const headingId = id ? `${id}-title` : undefined;
  return (
    <section id={id} aria-labelledby={headingId} className={styles.section} data-story>
      <Container className={styles.grid}>
        <div className={styles.aside}>
          <div className={styles.sticky}>
            {eyebrow && <p className={styles.eyebrow}>{eyebrow}</p>}
            <h2 id={headingId} className={styles.title}>
              {title}
            </h2>
            <ol className={styles.nav} aria-label={stepsLabel}>
              {steps.map((step, index) => (
                <li key={step.title} className={styles.navItem}>
                  <span className={styles.navNumber} aria-hidden="true">
                    {index + 1}
                  </span>
                  {step.title}
                </li>
              ))}
            </ol>
          </div>
        </div>
        <ol className={styles.steps}>
          {steps.map((step, index) => (
            <li
              key={step.title}
              className={`${styles.step} ${reveal.item}`}
              data-reveal
              data-story-step={index + 1}
            >
              <div className={styles.stepText}>
                <span className={styles.number} aria-hidden="true">
                  {String(index + 1).padStart(2, '0')}
                </span>
                <h3 className={styles.stepTitle}>{step.title}</h3>
                <p className={styles.stepBody}>{step.text}</p>
              </div>
              <div className={styles.media}>{step.media}</div>
            </li>
          ))}
        </ol>
      </Container>
    </section>
  );
}
