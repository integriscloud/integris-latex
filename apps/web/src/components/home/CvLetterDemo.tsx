'use client';

import { FileText } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { type DemoScreen, DemoWizard, finalFrame, wizardFrames } from './DemoWizard';
import styles from './cv-letter-demo.module.css';

/** One of the two documents: its tab, screens of its wizard, its compiled page. */
export interface CvLetterPart {
  tab: string;
  template: string;
  screens: readonly DemoScreen[];
  /** Compiled page (public/home/docs, without width and extension). */
  page: string;
}

const HOLD_MS = 2600;

/**
 * Demonstration of the CV and cover letter section, in two parts: the questions of the CV are
 * filled in and the photo added, then its real compiled page appears; then the same for the
 * letter. Plays only on screen; with "reduce motion", both pages still and every answer shown.
 */
export function CvLetterDemo({
  parts,
  label,
  nav,
}: {
  parts: readonly [CvLetterPart, CvLetterPart];
  label: string;
  nav: { previous: string; next: string };
}) {
  const root = useRef<HTMLDivElement>(null);
  const [part, setPart] = useState(0);
  const [tick, setTick] = useState(0);
  const [running, setRunning] = useState(false);
  const [still, setStill] = useState(false);
  const [ready, setReady] = useState(false);
  const current = parts[part]!;
  // The wizard's screens, then the page, then a pause before the other document.
  const frames = useMemo(() => wizardFrames(current.screens, { pace: 0.85 }), [current]);
  const pageAt = frames.length;
  const end = pageAt + 1;

  useEffect(() => {
    const element = root.current;
    if (!element) return;
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    let onScreen = false;
    const update = () => {
      setStill(motion.matches);
      setRunning(onScreen && !motion.matches && document.visibilityState === 'visible');
    };
    const near = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        setReady(true);
        near.disconnect();
      },
      { rootMargin: '100% 0px' },
    );
    const seen = new IntersectionObserver(([entry]) => {
      onScreen = Boolean(entry?.isIntersecting);
      update();
    });
    near.observe(element);
    seen.observe(element);
    motion.addEventListener('change', update);
    document.addEventListener('visibilitychange', update);
    update();
    return () => {
      near.disconnect();
      seen.disconnect();
      motion.removeEventListener('change', update);
      document.removeEventListener('visibilitychange', update);
    };
  }, []);

  useEffect(() => {
    if (!running) return;
    const delay = tick < frames.length ? frames[tick]![0] : tick < end ? 650 : HOLD_MS;
    const timer = window.setTimeout(() => {
      if (tick < end) {
        setTick(tick + 1);
      } else {
        setTick(0);
        setPart((index) => (index + 1) % parts.length);
      }
    }, delay);
    return () => window.clearTimeout(timer);
  }, [end, frames, parts.length, running, tick]);

  const shownTick = still ? Number.POSITIVE_INFINITY : tick;
  const frame =
    shownTick >= frames.length
      ? finalFrame(current.screens)
      : shownTick === 0
        ? { ...frames[0]![1], typed: [] }
        : frames[shownTick - 1]![1];

  return (
    <div ref={root} className={styles.demo} data-still={still || undefined}>
      <div className={styles.tabs} aria-hidden="true">
        {parts.map((item, index) => (
          <span key={item.tab} className={index === part ? styles.tabOn : styles.tab}>
            <FileText size={14} strokeWidth={2} />
            {item.tab}
          </span>
        ))}
      </div>
      <div className={styles.body} role="img" aria-label={label}>
        <div className={styles.form} aria-hidden="true">
          <p className={styles.template}>{current.template}</p>
          <DemoWizard screen={current.screens[frame.screen]!} frame={frame} labels={nav} />
        </div>
        <div className={styles.paper} aria-hidden="true">
          {parts.map((item, index) => (
            <span
              key={item.page}
              className={
                still || (index === part && shownTick >= pageAt)
                  ? styles.pageOn
                  : index === part
                    ? styles.pageGhost
                    : styles.page
              }
              data-index={index}
            >
              {ready && (
                <picture>
                  <source type="image/avif" srcSet={`${item.page}-640.avif`} />
                  <img
                    src={`${item.page}-640.webp`}
                    width={640}
                    height={905}
                    alt=""
                    decoding="async"
                  />
                </picture>
              )}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
