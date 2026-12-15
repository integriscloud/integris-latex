'use client';

import { Check, Download, FileText, Play, Search } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  type DemoFrame,
  type DemoScreen,
  DemoWizard,
  finalFrame,
  wizardFrames,
} from './DemoWizard';
import styles from './hero-demo.module.css';

/** A document the demonstration makes, from the gallery to its PDF. */
export interface DemoDoc {
  /** Index of its template among the gallery thumbnails. */
  thumb: number;
  /** Screens of its wizard (real labels) with the fictional answers typed in. */
  screens: readonly DemoScreen[];
  /** File open in the editor and its real lines (the data file the wizard wrote). */
  file: string;
  code: readonly string[];
  /** Pages of the compiled PDF, without width and extension (public/home/docs). */
  pages: readonly string[];
}

export interface HeroDemoLabels {
  /** Accessible description of the whole demonstration (it is an image otherwise). */
  label: string;
  product: string;
  steps: { gallery: string; wizard: string; editor: string };
  search: string;
  previous: string;
  next: string;
  compile: string;
  compiling: string;
  compiled: string;
  download: string;
  noPdf: string;
}

type Scene = 'gallery' | 'wizard' | 'editor';

interface State {
  doc: number;
  scene: Scene;
  wizard: DemoFrame;
  /** What the pointer is on ("thumb", "field-0", "next", "compile"…), and if it presses it. */
  cursor: string;
  pressed: string | null;
  compile: 'idle' | 'running' | 'done';
  pdf: boolean;
  /** Page of the PDF shown. */
  page: number;
  ping: boolean;
}

const START: DemoFrame = {
  screen: 0,
  typed: [],
  field: -1,
  items: 0,
  photo: false,
  target: 'none',
  pressed: false,
};

const initial = (doc: number): State => ({
  doc,
  scene: 'gallery',
  wizard: START,
  cursor: 'start',
  pressed: null,
  compile: 'idle',
  pdf: false,
  page: 0,
  ping: false,
});

/** The last picture: the PDF of the first document, compiled (shown with "reduce motion"). */
const still = (docs: readonly DemoDoc[]): State => ({
  ...initial(0),
  scene: 'editor',
  wizard: finalFrame(docs[0]!.screens),
  compile: 'done',
  pdf: true,
});

/** Screens played: all of them, or those marked for the phones' shorter loop. */
const played = (doc: DemoDoc, short: boolean) =>
  short ? doc.screens.filter((screen) => screen.short) : doc.screens;

type Step = [delay: number, change: (state: State) => State];

/** A source line with its commands and its trailing comment coloured, as in the editor. */
function codeLine(line: string) {
  const comment = line.search(/(^|[^\\])%/);
  const at = comment < 0 ? -1 : line[comment] === '%' ? comment : comment + 1;
  const code = at >= 0 ? line.slice(0, at) : line;
  return (
    <>
      {code.split(/(\\[A-Za-z]+)/).map((part, index) =>
        part.startsWith('\\') ? (
          <span key={index} className={styles.command}>
            {part}
          </span>
        ) : (
          part
        ),
      )}
      {at >= 0 && <span className={styles.comment}>{line.slice(at)}</span>}
    </>
  );
}

/**
 * The steps of one document: choose it in the gallery (computers only), go through the wizard's
 * screens — fields typed, items added, "Suivant" — create the project, compile, then the pages
 * of the PDF and its download button. 15 to 20 s on a computer.
 */
function stepsOf(doc: DemoDoc, index: number, short: boolean): Step[] {
  const steps: Step[] = [[0, () => ({ ...initial(index), scene: short ? 'wizard' : 'gallery' })]];
  if (!short) {
    steps.push(
      [800, (s) => ({ ...s, cursor: 'thumb' })],
      [800, (s) => ({ ...s, pressed: 'thumb' })],
      [240, (s) => ({ ...s, pressed: null, scene: 'wizard' })],
    );
  }
  for (const [delay, frame] of wizardFrames(played(doc, short), { pace: short ? 0.8 : 0.9 })) {
    steps.push([
      delay,
      (s) => ({
        ...s,
        wizard: frame,
        cursor: frame.target,
        pressed: frame.pressed ? frame.target : null,
      }),
    ]);
  }
  steps.push(
    [240, (s) => ({ ...s, pressed: null, scene: 'editor', cursor: 'compile' })],
    [900, (s) => ({ ...s, pressed: 'compile' })],
    [220, (s) => ({ ...s, pressed: null, compile: 'running' })],
    [1400, (s) => ({ ...s, compile: 'done', pdf: true })],
  );
  // Every page of a longer document, one after the other.
  for (let page = 1; page < doc.pages.length; page += 1) {
    steps.push([1000, (s) => ({ ...s, page })]);
  }
  steps.push(
    [700, (s) => ({ ...s, cursor: 'download' })],
    [600, (s) => ({ ...s, ping: true, pressed: 'download' })],
    [260, (s) => ({ ...s, pressed: null })],
    [1900, (s) => s],
  );
  return steps;
}

/**
 * Demonstration of the hero: the real path of a document, in a browser frame, in a loop — the
 * gallery and its real thumbnails, the wizard's screens one after the other ("Étape 5 sur 11",
 * fields typed in with fictional answers, experiences and skills added), the editor with the data
 * file the wizard wrote, the compilation, then the pages of the PDF compiled from the very same
 * data and its download button; a CV, then a cover letter, then a thesis. The first
 * picture already shows the gallery (server HTML). The PDF pages are drawn on a canvas once the
 * page reacts: they never count as the first screen's largest paint. Runs only on screen and in a
 * visible tab; with "reduce motion", the compiled PDF of the CV, still. Phones: a shorter loop
 * (questions, then the PDF).
 */
export function HeroDemo({
  labels,
  docs,
  thumbs,
}: {
  labels: HeroDemoLabels;
  docs: readonly DemoDoc[];
  thumbs: readonly { name: string; src: string }[];
}) {
  const root = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const pointer = useRef<HTMLSpanElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const pages = useRef(new Map<string, HTMLImageElement>());
  const [state, setState] = useState<State>(() => initial(0));
  const [running, setRunning] = useState(false);
  const [short, setShort] = useState(false);
  const doc = docs[state.doc]!;
  const screens = played(doc, short);
  const screen = screens[Math.min(state.wizard.screen, screens.length - 1)]!;

  // On screen, in a visible tab, without "reduce motion"; phones play the short loop.
  useEffect(() => {
    const element = root.current;
    if (!element) return;
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    const phone = matchMedia('(max-width: 599px)');
    let onScreen = false;
    const update = () => {
      setShort(phone.matches);
      if (motion.matches) {
        setRunning(false);
        setState(still(docs));
        return;
      }
      setRunning(onScreen && document.visibilityState === 'visible');
    };
    const observer = new IntersectionObserver(([entry]) => {
      onScreen = Boolean(entry?.isIntersecting);
      update();
    });
    observer.observe(element);
    motion.addEventListener('change', update);
    phone.addEventListener('change', update);
    document.addEventListener('visibilitychange', update);
    update();
    return () => {
      observer.disconnect();
      motion.removeEventListener('change', update);
      phone.removeEventListener('change', update);
      document.removeEventListener('visibilitychange', update);
    };
  }, [docs]);

  // The timeline: every step after the previous one, then the next document, in a loop.
  const timeline = useMemo(
    () => docs.flatMap((item, index) => stepsOf(item, index, short)),
    [docs, short],
  );
  const position = useRef(0);
  useEffect(() => {
    if (!running) return;
    let timer = 0;
    const next = () => {
      const [delay, change] = timeline[position.current % timeline.length]!;
      timer = window.setTimeout(() => {
        setState(change);
        position.current = (position.current + 1) % timeline.length;
        next();
      }, delay);
    };
    next();
    return () => window.clearTimeout(timer);
  }, [running, timeline]);

  // The pointer goes to the element it acts on (measured: the layout follows the frame's width).
  useEffect(() => {
    const box = stage.current;
    const hand = pointer.current;
    if (!box || !hand) return;
    const target = box.querySelector<HTMLElement>(
      `[data-scene="${state.scene}"] [data-target="${state.cursor}"]`,
    );
    const frame = box.getBoundingClientRect();
    const rect = target?.getBoundingClientRect();
    // On a field, beside the text being typed (at its right end), never over it.
    const typing = state.cursor.startsWith('field-');
    const across = typing ? rect && rect.width - 28 : rect && Math.min(rect.width * 0.6, 80);
    const x = rect ? rect.left - frame.left + (across ?? 0) : frame.width * 0.78;
    const y = rect ? rect.top - frame.top + rect.height * 0.55 : frame.height * 0.82;
    hand.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
  }, [state.cursor, state.scene, state.doc, state.wizard.screen, short]);

  // The PDF pages, fetched once the page reacts (the next one while this one plays).
  const load = useCallback((src: string) => {
    let image = pages.current.get(src);
    if (!image) {
      image = new Image();
      image.decoding = 'async';
      image.src = src;
      pages.current.set(src, image);
    }
    return image;
  }, []);
  const pdfSrc = (page: string) => `${page}-640.webp`;
  useEffect(() => {
    for (const page of doc.pages) load(pdfSrc(page));
    load(pdfSrc(docs[(state.doc + 1) % docs.length]!.pages[0]!));
  }, [doc, docs, load, state.doc]);
  useEffect(() => {
    const target = canvas.current;
    if (!target || !state.pdf) return;
    const image = load(pdfSrc(doc.pages[state.page] ?? doc.pages[0]!));
    const draw = () => {
      // The whole page, as large as its box allows.
      const box = target.parentElement!;
      const style = getComputedStyle(box);
      const room = {
        width: box.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight),
        height: box.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom),
      };
      const width = Math.floor(
        Math.min(room.width, (room.height * image.naturalWidth) / image.naturalHeight),
      );
      const height = Math.round((width * image.naturalHeight) / image.naturalWidth);
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      target.width = Math.round(width * ratio);
      target.height = Math.round(height * ratio);
      target.style.width = `${width}px`;
      target.style.height = `${height}px`;
      target.getContext('2d')?.drawImage(image, 0, 0, target.width, target.height);
    };
    if (image.complete && image.naturalWidth) draw();
    else image.addEventListener('load', draw, { once: true });
    return () => image.removeEventListener('load', draw);
  }, [doc, load, state.pdf, state.page]);

  const pressed = (target: string) => (state.pressed === target ? styles.pressed : undefined);

  return (
    <div
      ref={root}
      className={styles.demo}
      role="img"
      aria-label={labels.label}
      data-scene={state.scene}
      data-short={short || undefined}
    >
      <div className={styles.window} aria-hidden="true">
        <div className={styles.chrome}>
          <span className={styles.dots}>
            <i />
            <i />
            <i />
          </span>
          <span className={styles.address}>{labels.product}</span>
        </div>
        <div className={styles.tabs}>
          {(['gallery', 'wizard', 'editor'] as const).map((scene) => (
            <span key={scene} className={state.scene === scene ? styles.tabOn : styles.tab}>
              {labels.steps[scene]}
            </span>
          ))}
        </div>
        <div ref={stage} className={styles.stage}>
          {/* The gallery: real thumbnails of our templates. */}
          <div className={styles.scene} data-scene="gallery">
            <div className={styles.search}>
              <Search size={14} strokeWidth={2} />
              {labels.search}
            </div>
            <ul className={styles.grid}>
              {thumbs.map((thumb, index) => (
                <li
                  key={thumb.src}
                  className={[
                    styles.card,
                    index === doc.thumb && state.cursor === 'thumb' && styles.cardOn,
                    index === doc.thumb && pressed('thumb'),
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  data-target={index === doc.thumb ? 'thumb' : undefined}
                >
                  <picture>
                    <source type="image/avif" srcSet={`${thumb.src}-180.avif`} />
                    <img src={`${thumb.src}-180.webp`} width={180} height={255} alt="" />
                  </picture>
                  <span className={styles.cardName}>{thumb.name}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* The wizard: its real screens, the fictional answers typed in, beside its preview. */}
          <div className={styles.scene} data-scene="wizard">
            <div className={styles.wizard}>
              <DemoWizard
                screen={screen}
                frame={state.wizard}
                labels={{ previous: labels.previous, next: labels.next }}
              />
              <picture className={styles.chosen}>
                <source type="image/avif" srcSet={`${thumbs[doc.thumb]!.src}-180.avif`} />
                <img src={`${thumbs[doc.thumb]!.src}-180.webp`} width={180} height={255} alt="" />
              </picture>
            </div>
          </div>

          {/* The editor: the template's real source, the compilation, the PDF. */}
          <div className={styles.scene} data-scene="editor">
            <div className={styles.editorBar}>
              <span className={styles.file}>
                <FileText size={13} strokeWidth={1.75} />
                {doc.file}
              </span>
              <span
                className={`${styles.compile} ${pressed('compile') ?? ''}`}
                data-target="compile"
              >
                <Play size={12} strokeWidth={2.25} />
                {labels.compile}
              </span>
            </div>
            <div className={styles.editor}>
              <ol className={styles.code}>
                {doc.code.map((line, index) => (
                  <li key={index}>{codeLine(line)}</li>
                ))}
              </ol>
              <div className={styles.pdf}>
                <div className={styles.pdfBar}>
                  <span className={state.compile === 'done' ? styles.statusDone : styles.status}>
                    {state.compile === 'running' ? (
                      labels.compiling
                    ) : state.compile === 'done' ? (
                      <>
                        <Check size={12} strokeWidth={2.25} />
                        {labels.compiled}
                      </>
                    ) : (
                      labels.noPdf
                    )}
                  </span>
                  <span
                    className={[
                      styles.download,
                      state.pdf && styles.downloadOn,
                      state.ping && styles.ping,
                      pressed('download'),
                    ]
                      .filter(Boolean)
                      .join(' ')}
                    data-target="download"
                    title={labels.download}
                  >
                    <Download size={13} strokeWidth={2} />
                  </span>
                </div>
                <div className={state.compile === 'running' ? styles.progressOn : styles.progress}>
                  <i />
                </div>
                <div className={styles.page}>
                  <canvas ref={canvas} className={state.pdf ? styles.canvasOn : styles.canvas} />
                </div>
              </div>
            </div>
          </div>

          <span ref={pointer} className={running ? styles.pointer : styles.pointerOff}>
            <svg width="20" height="22" viewBox="0 0 20 22">
              <path d="M2 1.5 L2 17 L6.2 13.4 L9 20 L12 18.7 L9.3 12.2 L15 12.2 Z" />
            </svg>
          </span>
        </div>
      </div>
    </div>
  );
}
