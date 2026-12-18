'use client';

import { GOOGLE_OUTCOMES, type GoogleOutcome } from '@integris/shared';
import { useEffect, useState } from 'react';

/**
 * What the return from Google tells this page (`#google=…`, set by the API's redirection), read
 * once the page reacts; the fragment is then removed from the address bar.
 */
export function useGoogleOutcome(): [GoogleOutcome | null, () => void] {
  const [outcome, setOutcome] = useState<GoogleOutcome | null>(null);
  useEffect(() => {
    const value = new URLSearchParams(location.hash.slice(1)).get('google');
    if (!value || !(GOOGLE_OUTCOMES as readonly string[]).includes(value)) return;
    history.replaceState(history.state, '', location.pathname + location.search);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read from the address once
    setOutcome(value as GoogleOutcome);
  }, []);
  return [outcome, () => setOutcome(null)];
}
