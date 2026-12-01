'use client';

import { type ReactNode, useSyncExternalStore } from 'react';
import styles from './hydration-gate.module.css';

const subscribe = () => () => {};

/** False in the server HTML and while React hydrates it, true once the page reacts. */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
}

export interface HydrationGateProps {
  children: ReactNode;
}

/**
 * Keeps the buttons, fields and choices of the page disabled until React has
 * hydrated it: on a slow phone, a tap on the server HTML would otherwise be lost (a radio checked
 * by the browser, then reset by React). They look disabled meanwhile, the area is marked busy,
 * and `data-hydrated="true"` tells when it reacts. Links stay usable. Adds no box of its own.
 */
export function HydrationGate({ children }: HydrationGateProps) {
  const hydrated = useHydrated();
  return (
    <fieldset
      className={styles.gate}
      disabled={!hydrated}
      aria-busy={!hydrated}
      data-hydrated={hydrated ? 'true' : undefined}
    >
      {children}
    </fieldset>
  );
}
