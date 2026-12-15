'use client';

import { useEffect, useRef } from 'react';
import styles from './count-up.module.css';

const DURATION_MS = 1200;

/**
 * A number counted up from 0 the first time it comes into view. The server HTML and screen
 * readers always hold the real value; with "reduce motion", or already on screen, it never moves.
 */
export function CountUp({ value, className }: { value: number; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const node = ref.current;
    if (!node || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (node.getBoundingClientRect().top < window.innerHeight) return;
    let frame = 0;
    node.textContent = '0';
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting) return;
      observer.disconnect();
      const start = performance.now();
      const tick = (now: number) => {
        const progress = Math.min(1, (now - start) / DURATION_MS);
        node.textContent = String(Math.round(value * (1 - (1 - progress) ** 3)));
        if (progress < 1) frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    });
    observer.observe(node);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      node.textContent = String(value);
    };
  }, [value]);

  return (
    <span className={className}>
      <span ref={ref} aria-hidden="true" className={styles.digits}>
        {value}
      </span>
      <span className={styles.hidden}>{value}</span>
    </span>
  );
}
