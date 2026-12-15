'use client';

import { ArrowRight, Check } from 'lucide-react';
import { type KeyboardEvent, useEffect, useMemo, useRef, useState } from 'react';
import { type DemoScreen, DemoWizard, finalFrame, wizardFrames } from './DemoWizard';
import styles from './doc-gallery.module.css';

/** A type of document of the gallery, with a real template. */
export interface GalleryDoc {
  id: string;
  /** Name of the type ("Mémoire") and of its template ("Toge"). */
  label: string;
  template: string;
  /** Page of the template in the public gallery. */
  href: string;
  /** Screens of its wizard (real labels) with the fictional answers of the pictures. */
  screens: readonly DemoScreen[];
  /** What the template prepares, shown one by one after the answers ("Sommaire automatique"). */
  parts: readonly string[];
  /** Pages of the compiled PDF (public/home/docs, without width and extension). */
  pages: readonly string[];
  landscape: boolean;
  /** The three steps, written out (read by screen readers, shown with "reduce motion"). */
  steps: readonly [string, string, string];
}

export interface DocGalleryLabels {
  /** Accessible names of the list of types and of the cards (phones). */
  list: string;
  use: string;
  /** "Aperçu du modèle {name}". */
  preview: string;
  /** "Précédent" and "Suivant", as in the wizards. */
  nav: { previous: string; next: string };
}

/** Shortest time a type stays shown before the gallery moves on by itself. */
const ADVANCE_MS = 5800;
const PART_MS = 380;
/** The wizards play a little faster in the gallery than in the hero. */
const PACE = 0.7;
/** Time the result stays in sight before the next type. */
const HOLD_MS = 1600;

/** Timer bars of the tabs, by whole seconds (a class each: no inline style). */
const TIMERS = [6, 7, 8, 9, 10, 11, 12] as const;

/** The frames of a card: its wizard's screens, then what the template prepares and its pages. */
function cardTimeline(doc: GalleryDoc) {
  const wizard = wizardFrames(doc.screens, { pace: PACE });
  const after = doc.parts.length + doc.pages.length;
  const delays = [...wizard.map(([delay]) => delay), ...Array<number>(after).fill(PART_MS)];
  return { wizard, after, delays };
}

/** How long a type plays, then rests, before the gallery moves on (whole seconds). */
export function advanceOf(doc: GalleryDoc): number {
  const total = cardTimeline(doc).delays.reduce((sum, delay) => sum + delay, 0) + HOLD_MS;
  const seconds = Math.ceil(Math.max(ADVANCE_MS, total) / 1000);
  return Math.min(seconds, TIMERS[TIMERS.length - 1]!) * 1000;
}

/**
 * Frames played so far of the playing card (null: everything shown). The card is mounted again
 * for each play (its key), so the count starts from zero.
 */
function usePlayback(doc: GalleryDoc, playing: boolean) {
  const [tick, setTick] = useState(0);
  const { delays } = useMemo(() => cardTimeline(doc), [doc]);
  useEffect(() => {
    if (!playing || tick >= delays.length) return;
    const timer = window.setTimeout(() => setTick((count) => count + 1), delays[tick]);
    return () => window.clearTimeout(timer);
  }, [delays, playing, tick]);
  return playing ? tick : null;
}

/**
 * One type of document: its questions filled in one by one, what the template prepares, then the
 * real pages of its compiled PDF. Only the playing card moves; the others show their result.
 */
function Card({
  doc,
  playing,
  ready,
  labels,
  id,
  tab,
}: {
  doc: GalleryDoc;
  playing: boolean;
  ready: boolean;
  labels: DocGalleryLabels;
  id: string;
  tab: string;
}) {
  const tick = usePlayback(doc, playing);
  const { wizard } = useMemo(() => cardTimeline(doc), [doc]);
  // Before the first frame, the first screen empty; once the wizard is done, its last screen.
  const frame =
    tick === null || tick > wizard.length
      ? finalFrame(doc.screens)
      : tick === 0
        ? { ...wizard[0]![1], typed: [] }
        : wizard[tick - 1]![1];
  const after = tick === null ? Number.POSITIVE_INFINITY : Math.max(0, tick - wizard.length);

  return (
    <article
      id={id}
      className={styles.card}
      data-playing={playing || undefined}
      aria-labelledby={tab}
      data-card
    >
      <div className={styles.form}>
        <p className={styles.template}>{doc.template}</p>
        <div className={styles.screen} aria-hidden="true">
          <DemoWizard screen={doc.screens[frame.screen]!} frame={frame} labels={labels.nav} />
        </div>
        <ul className={styles.parts}>
          {doc.parts.map((part, index) => (
            <li key={part} className={after > index ? styles.partOn : styles.part}>
              <Check size={14} strokeWidth={2.25} aria-hidden="true" />
              {part}
            </li>
          ))}
        </ul>
        <ol className={styles.steps}>
          {doc.steps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
        <a className={styles.use} href={doc.href}>
          {labels.use}
          <ArrowRight size={16} strokeWidth={2} aria-hidden="true" />
        </a>
      </div>
      <div
        className={doc.landscape ? styles.sheetsWide : styles.sheets}
        role="img"
        aria-label={labels.preview.replace('{name}', doc.template)}
      >
        {doc.pages.map((page, index) => {
          const width = doc.landscape ? 400 : 320;
          const shown = after > doc.parts.length + index;
          return (
            // The first page waits in light while the questions fill in: never an empty frame.
            <span
              key={page}
              className={shown ? styles.sheetOn : index === 0 ? styles.sheetGhost : styles.sheet}
              data-index={index}
            >
              {ready && (
                <picture>
                  <source type="image/avif" srcSet={`${page}-${width}.avif`} />
                  <img
                    src={`${page}-${width}.webp`}
                    width={width}
                    height={doc.landscape ? 225 : 453}
                    alt=""
                    decoding="async"
                  />
                </picture>
              )}
            </span>
          );
        })}
      </div>
    </article>
  );
}

/**
 * Gallery of the types of documents of the home page. On computers, the types are a list of tabs
 * (hover, click or keyboard arrows choose one) beside a card playing that type: its questions are
 * filled in, then its real compiled pages appear. Without interaction it moves on by itself every
 * few seconds, and pauses under the pointer or the keyboard focus. On phones, cards slide under
 * the finger and the centred one plays. With "reduce motion": every card still, its three steps
 * written out. Pictures load only when the gallery nears the screen.
 */
export function DocGallery({
  docs,
  labels,
}: {
  docs: readonly GalleryDoc[];
  labels: DocGalleryLabels;
}) {
  const root = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  // Each choice plays the card again from the start (its key changes).
  const [run, setRun] = useState(0);
  const [ready, setReady] = useState(false);
  const [visible, setVisible] = useState(false);
  const [still, setStill] = useState(false);
  const [paused, setPaused] = useState(false);
  const [phone, setPhone] = useState(false);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);

  useEffect(() => {
    const element = root.current;
    if (!element) return;
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    const small = matchMedia('(max-width: 959px)');
    const update = () => {
      setStill(motion.matches);
      setPhone(small.matches);
    };
    // Pictures a screen ahead; playing only on screen.
    const near = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          setReady(true);
          near.disconnect();
        }
      },
      { rootMargin: '100% 0px' },
    );
    const seen = new IntersectionObserver(([entry]) => setVisible(Boolean(entry?.isIntersecting)), {
      threshold: 0.25,
    });
    near.observe(element);
    seen.observe(element);
    motion.addEventListener('change', update);
    small.addEventListener('change', update);
    update();
    return () => {
      near.disconnect();
      seen.disconnect();
      motion.removeEventListener('change', update);
      small.removeEventListener('change', update);
    };
  }, []);

  // Computers: the next type every few seconds, unless paused, hidden or still.
  useEffect(() => {
    if (still || paused || !visible || phone) return;
    const timer = window.setTimeout(
      () => setActive((index) => (index + 1) % docs.length),
      advanceOf(docs[active]!),
    );
    return () => window.clearTimeout(timer);
  }, [active, docs, paused, phone, still, visible]);

  // Phones: the card in the middle of the track plays.
  useEffect(() => {
    const scroller = track.current;
    if (!scroller || !phone) return;
    const cards = [...scroller.querySelectorAll<HTMLElement>('[data-card]')];
    const centred = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          setActive(cards.indexOf(entry.target as HTMLElement));
          setRun((count) => count + 1);
        }
      },
      { root: scroller, rootMargin: '0px -40% 0px -40%' },
    );
    for (const card of cards) centred.observe(card);
    return () => centred.disconnect();
  }, [phone]);

  const choose = (index: number) => {
    if (index === active) return;
    setActive(index);
    setRun((count) => count + 1);
  };
  const onKey = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const next =
      event.key === 'ArrowDown' || event.key === 'ArrowRight'
        ? (index + 1) % docs.length
        : event.key === 'ArrowUp' || event.key === 'ArrowLeft'
          ? (index - 1 + docs.length) % docs.length
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? docs.length - 1
              : null;
    if (next === null) return;
    event.preventDefault();
    choose(next);
    tabs.current[next]?.focus();
  };

  return (
    <div
      ref={root}
      className={styles.gallery}
      data-still={still || undefined}
      onPointerEnter={() => setPaused(true)}
      onPointerLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setPaused(false);
      }}
    >
      <div
        className={styles.tabs}
        role="tablist"
        aria-label={labels.list}
        aria-orientation="vertical"
      >
        {docs.map((doc, index) => (
          <button
            key={doc.id}
            ref={(node) => {
              tabs.current[index] = node;
            }}
            type="button"
            role="tab"
            id={`doc-tab-${doc.id}`}
            aria-selected={index === active}
            aria-controls={`doc-card-${doc.id}`}
            tabIndex={index === active ? 0 : -1}
            className={styles.tab}
            onClick={() => choose(index)}
            onPointerEnter={() => choose(index)}
            onFocus={() => choose(index)}
            onKeyDown={(event) => onKey(event, index)}
          >
            <span className={styles.tabLabel}>{doc.label}</span>
            <span className={styles.tabTemplate}>{doc.template}</span>
            {index === active && !still && !paused && !phone && visible && (
              <span
                className={`${styles.timer} ${styles[`timer${advanceOf(doc) / 1000}`] ?? ''}`}
                aria-hidden="true"
              />
            )}
          </button>
        ))}
      </div>
      <div ref={track} className={styles.track} role="group" aria-label={labels.list}>
        {docs.map((doc, index) => (
          <div
            key={doc.id}
            className={styles.slot}
            data-active={index === active || undefined}
            role="tabpanel"
            id={`doc-card-${doc.id}`}
            aria-labelledby={`doc-tab-${doc.id}`}
            hidden={!phone && index !== active ? true : undefined}
          >
            <p className={styles.slotLabel}>{doc.label}</p>
            <Card
              key={index === active ? `run-${run}` : 'still'}
              doc={doc}
              playing={index === active && visible && !still}
              ready={ready}
              labels={labels}
              id={`doc-preview-${doc.id}`}
              tab={`doc-tab-${doc.id}`}
            />
          </div>
        ))}
      </div>
    </div>
  );
}
