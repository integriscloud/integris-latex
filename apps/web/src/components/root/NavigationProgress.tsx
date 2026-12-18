'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import styles from './navigation-progress.module.css';

/** A link to another page of this site, opened in this tab. */
function internalTarget(event: MouseEvent): URL | null {
  if (event.defaultPrevented || event.button !== 0) return null;
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return null;
  const link = (event.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
  if (!link || (link.target && link.target !== '_self') || link.hasAttribute('download')) {
    return null;
  }
  const url = new URL(link.href, location.href);
  if (url.origin !== location.origin) return null;
  // Only another page (the bar ends when the path changes).
  if (url.pathname === location.pathname) return null;
  return url;
}

/**
 * A thin gold bar at the top of the window while the next page loads after a click on a link:
 * it grows slowly, then fills and fades out once the address has changed. Decorative (the new
 * page's title is announced by the router). Transform and opacity only; still with "reduce
 * motion".
 */
export function NavigationProgress() {
  const pathname = usePathname();
  const [state, setState] = useState<'idle' | 'loading' | 'done'>('idle');
  const [shown, setShown] = useState(pathname);

  // The new page is there: the bar fills, then goes.
  if (pathname !== shown) {
    setShown(pathname);
    if (state === 'loading') setState('done');
  }

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (internalTarget(event)) setState('loading');
    };
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, []);

  useEffect(() => {
    if (state === 'idle') return;
    // Done: out after its fade; loading: never more than 15 s (a cancelled navigation).
    const timer = window.setTimeout(() => setState('idle'), state === 'done' ? 400 : 15_000);
    return () => window.clearTimeout(timer);
  }, [state]);

  return <div className={styles.bar} data-state={state} aria-hidden="true" />;
}
