'use client';

import type { WizardPreviewState } from '@integris/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { apiPost, apiRead, type ClientError } from '../../../lib/api-client';

const POLL_MS = 1500;
/** A preview not ready after this many checks (about 90 s) is given up. */
const POLL_TRIES = 60;

export interface PreviewImage {
  url: string;
  width: number;
  height: number;
}

export interface WizardPreview {
  /** Last image ready: kept while a new one is made, or when one fails. */
  image: PreviewImage | null;
  busy: boolean;
  /** Why the last request gave no image (limit reached, compilation failed…). */
  error: ClientError | 'failed' | null;
  /** Asks a preview of `body` (POST `endpoint`). */
  request: (body: object) => void;
}

/**
 * Previews compiled on demand for the wizard v2 (docs/spec.md, "Lot Perfectionnement V1", point
 * 3 bis): asked on a step change, a palette change or "Actualiser l'aperçu", never while typing.
 * One at a time: a request made while one runs waits for it, and only the latest is sent.
 */
export function useWizardPreview(endpoint: string): WizardPreview {
  const [image, setImage] = useState<PreviewImage | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<WizardPreview['error']>(null);
  const running = useRef(false);
  const waiting = useRef<object | null>(null);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const follow = useCallback(async (state: WizardPreviewState): Promise<void> => {
    let current = state;
    for (let tries = 0; current.state === 'pending' && tries < POLL_TRIES; tries += 1) {
      await new Promise((resolve) => setTimeout(resolve, POLL_MS));
      if (!alive.current) return;
      const next = await apiRead<WizardPreviewState>(`wizard-previews/${current.hash}`);
      if (!next.ok) {
        setError(next.error);
        return;
      }
      current = next.data;
    }
    if (current.state === 'ready') {
      setImage({ url: current.url, width: current.width, height: current.height });
      setError(null);
    } else {
      setError('failed');
    }
  }, []);

  const run = useCallback(
    async (first: object): Promise<void> => {
      running.current = true;
      setBusy(true);
      let body: object | null = first;
      let waits = 0;
      while (body && alive.current) {
        const result = await apiPost<WizardPreviewState>(endpoint, body);
        if (!alive.current) return;
        if (result.ok) {
          await follow(result.data);
        } else if (result.error.code === 'preview_busy' && waits < POLL_TRIES) {
          // An earlier preview of the user is still being made: this one waits for it.
          waits += 1;
          await new Promise((resolve) => setTimeout(resolve, POLL_MS));
          waiting.current ??= body;
        } else {
          setError(result.error);
        }
        body = waiting.current;
        waiting.current = null;
      }
      running.current = false;
      if (alive.current) setBusy(false);
    },
    [endpoint, follow],
  );

  const request = useCallback(
    (body: object) => {
      if (running.current) waiting.current = body;
      else void run(body);
    },
    [run],
  );

  return { image, busy, error, request };
}
