'use client';

import { type ReactNode, useEffect, useState } from 'react';
import styles from './auth-layout.module.css';

/** Time each strength stays on screen. */
const TURN_MS = 5000;

/**
 * The strengths of the product, one at a time, each for a few seconds (cross-fade and a short
 * rise); the dots show and choose one, which stops the turns, as do the pointer and the focus
 * while they are on it. Every strength stays in the list for screen readers. With "reduce
 * motion", or before the page reacts, the three are shown together.
 */
export function AuthHighlights({
  features,
  labels,
}: {
  /** Icons already drawn: a component cannot cross from the server page to this one. */
  features: readonly { icon: ReactNode; title: string; text: string }[];
  /** Name of each dot, e.g. "Atout 2 sur 3". */
  labels: readonly string[];
}) {
  const [current, setCurrent] = useState(0);
  // Turning: once the page reacts, without "reduce motion".
  const [turning, setTurning] = useState(false);
  const [paused, setPaused] = useState(false);
  const [stopped, setStopped] = useState(false);

  useEffect(() => {
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setTurning(!motion.matches);
    update();
    motion.addEventListener('change', update);
    return () => motion.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    if (!turning || paused || stopped || features.length < 2) return;
    const timer = window.setTimeout(
      () => setCurrent((index) => (index + 1) % features.length),
      TURN_MS,
    );
    return () => window.clearTimeout(timer);
  }, [turning, paused, stopped, current, features.length]);

  return (
    <div
      className={styles.highlights}
      data-turning={turning || undefined}
      onPointerEnter={() => setPaused(true)}
      onPointerLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <ul className={styles.features}>
        {features.map(({ icon, title, text }, index) => (
          <li key={title} className={styles.feature} data-current={index === current || undefined}>
            <span className={styles.featureIcon} aria-hidden="true">
              {icon}
            </span>
            <span className={styles.featureText}>
              <span className={styles.featureTitle}>{title}</span>
              {text}
            </span>
          </li>
        ))}
      </ul>
      {turning && features.length > 1 && (
        <div className={styles.dots}>
          {features.map(({ title }, index) => (
            <button
              key={title}
              type="button"
              className={styles.dot}
              aria-label={labels[index]}
              aria-pressed={index === current}
              onClick={() => {
                setCurrent(index);
                setStopped(true);
              }}
            />
          ))}
        </div>
      )}
    </div>
  );
}
