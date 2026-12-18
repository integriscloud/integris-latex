'use client';

import { useState } from 'react';
import { useRouter } from '../i18n/navigation';

/**
 * A short celebration before opening what was just created (SuccessBurst shown while
 * `celebrating`): the editor opens 0.7 s later, at once with "reduce motion".
 */
export function useCelebration() {
  const router = useRouter();
  const [celebrating, setCelebrating] = useState(false);
  const celebrate = (href: string) => {
    setCelebrating(true);
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.setTimeout(() => router.push(href), still ? 0 : 700);
  };
  return { celebrating, celebrate };
}
