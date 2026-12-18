'use client';

import { type RefObject, useCallback, useRef } from 'react';

/** A short sideways shake (transform only), the sign of a refused entry. */
const FRAMES: Keyframe[] = [
  { transform: 'translateX(0)' },
  { transform: 'translateX(-6px)' },
  { transform: 'translateX(5px)' },
  { transform: 'translateX(-3px)' },
  { transform: 'translateX(2px)' },
  { transform: 'translateX(0)' },
];

/**
 * Shakes an element without re-rendering it (Web Animations): `const [ref, shake] = useShake()`,
 * then `shake()` when an entry is refused. Nothing moves with "reduce motion"; the message that
 * explains the refusal is what tells it in every case.
 */
export function useShake<T extends HTMLElement>(): [RefObject<T | null>, () => void] {
  const ref = useRef<T>(null);
  const shake = useCallback(() => {
    const element = ref.current;
    if (!element?.animate || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    element.animate(FRAMES, { duration: 320, easing: 'cubic-bezier(0.2, 0, 0, 1)' });
  }, []);
  return [ref, shake];
}
