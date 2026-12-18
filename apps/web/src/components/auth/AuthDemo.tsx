'use client';

import { type ComponentType, useEffect, useState } from 'react';
import type { AuthDemoProps } from './AuthDemoPlayer';
import styles from './auth-demo.module.css';

/**
 * The short demonstration of the sign-in and sign-up panel, loaded after the form: once the page
 * has loaded and the browser is idle, on computers only (the panel is hidden below 960 px) and
 * without "reduce motion". Until then, and otherwise, its frame stays empty: nothing moves, and
 * the form never waits for it.
 */
export function AuthDemo(props: AuthDemoProps) {
  const [Player, setPlayer] = useState<ComponentType<AuthDemoProps> | null>(null);

  useEffect(() => {
    const computer = matchMedia('(min-width: 960px)');
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    if (!computer.matches || motion.matches) return;
    let cancelled = false;
    let idle = 0;
    let timer = 0;
    const start = () => {
      const load = () =>
        void import('./AuthDemoPlayer').then((module) => {
          if (!cancelled) setPlayer(() => module.AuthDemoPlayer);
        });
      // Safari has no requestIdleCallback.
      if (typeof window.requestIdleCallback === 'function') {
        idle = window.requestIdleCallback(load, { timeout: 2000 });
      } else {
        timer = window.setTimeout(load, 600);
      }
    };
    if (document.readyState === 'complete') start();
    else window.addEventListener('load', start, { once: true });
    return () => {
      cancelled = true;
      window.removeEventListener('load', start);
      if (idle) window.cancelIdleCallback(idle);
      window.clearTimeout(timer);
    };
  }, []);

  return (
    <div className={styles.slot} role="img" aria-label={props.label}>
      {Player && <Player {...props} />}
    </div>
  );
}
