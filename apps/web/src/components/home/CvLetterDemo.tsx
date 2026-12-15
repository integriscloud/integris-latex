'use client';

import { Check, FileText, ImagePlus } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import styles from './cv-letter-demo.module.css';

/** One of the two documents: its tab, its real questions with fictional answers, its page. */
export interface CvLetterPart {
  tab: string;
  template: string;
  fields: readonly { label: string; value: string }[];
  photo?: string;
  /** Compiled page (public/home/docs, without width and extension). */
  page: string;
}

const TYPE_MS = 30;
const HOLD_MS = 2600;

/**
 * Demonstration of the CV and cover letter section, in two parts: the questions of the CV are
 * filled in and the photo added, then its real compiled page appears; then the same for the
 * letter. Plays only on screen; with "reduce motion", both pages still and every answer shown.
 */
export function CvLetterDemo({
  parts,
  label,
  photoLabel,
}: {
  parts: readonly [CvLetterPart, CvLetterPart];
  label: string;
  photoLabel: string;
}) {
  const root = useRef<HTMLDivElement>(null);
  const [part, setPart] = useState(0);
  const [tick, setTick] = useState(0);
  const [running, setRunning] = useState(false);
  const [still, setStill] = useState(false);
  const [ready, setReady] = useState(false);
  const current = parts[part]!;
  const total = current.fields.reduce((sum, field) => sum + field.value.length, 0);
  // Typing, then the photo (CV), then the page, then a pause before the other document.
  const photoAt = total + 1;
  const pageAt = photoAt + (current.photo ? 1 : 0);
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
    const delay = tick === 0 ? 500 : tick < total ? TYPE_MS : tick < end ? 650 : HOLD_MS;
    const timer = window.setTimeout(() => {
      if (tick < end) {
        setTick(tick + 1);
      } else {
        setTick(0);
        setPart((index) => (index + 1) % parts.length);
      }
    }, delay);
    return () => window.clearTimeout(timer);
  }, [end, parts.length, running, tick, total]);

  const shownTick = still ? Number.POSITIVE_INFINITY : tick;
  const starts = current.fields.map((_, index) =>
    current.fields.slice(0, index).reduce((sum, field) => sum + field.value.length, 0),
  );
  const typing = current.fields.findIndex(
    (field, index) => shownTick - starts[index]! < field.value.length,
  );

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
          {current.fields.map((field, index) => (
            <div key={field.label} className={styles.field}>
              <span className={styles.label}>{field.label}</span>
              <span className={typing === index && running ? styles.inputOn : styles.input}>
                {field.value.slice(0, Math.max(0, shownTick - starts[index]!))}
              </span>
            </div>
          ))}
          {current.photo && (
            <span className={shownTick >= photoAt ? styles.photoOn : styles.photo}>
              {shownTick >= photoAt ? (
                // The drawn silhouette of the CV templates (no real person), a static file.
                // eslint-disable-next-line @next/next/no-img-element
                <img src={current.photo} width={96} height={128} alt="" />
              ) : (
                <ImagePlus size={18} strokeWidth={1.75} />
              )}
              {photoLabel}
              {shownTick >= photoAt && <Check size={14} strokeWidth={2.25} />}
            </span>
          )}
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
