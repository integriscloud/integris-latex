'use client';

import { Check, Download, FileText, ImagePlus, Play, Search } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import styles from './hero-demo.module.css';

/** A document the demonstration makes, from the gallery to its PDF. */
export interface DemoDoc {
  /** Index of its template among the gallery thumbnails. */
  thumb: number;
  /** Questions of the wizard (real labels) and the fictional answers typed in. */
  fields: readonly { label: string; value: string }[];
  /** A CV: its photo is added in the wizard. */
  photo: boolean;
  /** "Créer mon CV" or "Créer mon document", as in the wizard. */
  create: string;
  /** File open in the editor and real lines of the template's source. */
  file: string;
  code: readonly string[];
  /** First page of the compiled PDF, without width and extension (public/home/docs). */
  pdf: string;
}

export interface HeroDemoLabels {
  /** Accessible description of the whole demonstration (it is an image otherwise). */
  label: string;
  product: string;
  steps: { gallery: string; wizard: string; editor: string };
  search: string;
  photo: string;
  compile: string;
  compiling: string;
  compiled: string;
  download: string;
  noPdf: string;
}

type Scene = 'gallery' | 'wizard' | 'editor';
type Target = 'start' | 'thumb' | 'field' | 'create' | 'compile' | 'download';

interface State {
  doc: number;
  scene: Scene;
  /** Characters typed in each field of the current document. */
  typed: number[];
  photo: boolean;
  cursor: Target;
  /** Index of the field being typed (cursor target), -1 before. */
  field: number;
  pressed: Target | null;
  compile: 'idle' | 'running' | 'done';
  pdf: boolean;
  ping: boolean;
}

const initial = (doc: number): State => ({
  doc,
  scene: 'gallery',
  typed: [],
  photo: false,
  cursor: 'start',
  field: -1,
  pressed: null,
  compile: 'idle',
  pdf: false,
  ping: false,
});

/** The last picture: the PDF of the first document, compiled (shown with "reduce motion"). */
const still = (docs: readonly DemoDoc[]): State => ({
  ...initial(0),
  scene: 'editor',
  typed: docs[0]!.fields.map((field) => field.value.length),
  photo: docs[0]!.photo,
  compile: 'done',
  pdf: true,
});

type Step = [delay: number, change: (state: State) => State];

/** A source line with its commands and its trailing comment coloured, as in the editor. */
function codeLine(line: string) {
  const comment = line.indexOf('%');
  const code = comment >= 0 ? line.slice(0, comment) : line;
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
      {comment >= 0 && <span className={styles.comment}>{line.slice(comment)}</span>}
    </>
  );
}
const TYPE_MS = 38;

/**
 * The steps of one document: choose it in the gallery (computers only), answer the questions,
 * create the project, compile, then the PDF and its download button. About 13 s.
 */
function stepsOf(doc: DemoDoc, index: number, short: boolean): Step[] {
  const steps: Step[] = [[0, () => ({ ...initial(index), scene: short ? 'wizard' : 'gallery' })]];
  if (!short) {
    steps.push(
      [900, (s) => ({ ...s, cursor: 'thumb' })],
      [900, (s) => ({ ...s, pressed: 'thumb' })],
      [260, (s) => ({ ...s, pressed: null, scene: 'wizard' })],
    );
  }
  doc.fields.forEach((field, i) => {
    steps.push([i === 0 ? 650 : 260, (s) => ({ ...s, field: i, cursor: 'field' })]);
    for (let c = 1; c <= field.value.length; c += 1) {
      steps.push([TYPE_MS, (s) => ({ ...s, typed: Object.assign([...s.typed], { [i]: c }) })]);
    }
  });
  if (doc.photo) steps.push([350, (s) => ({ ...s, photo: true })]);
  steps.push(
    [600, (s) => ({ ...s, field: -1, cursor: 'create' })],
    [700, (s) => ({ ...s, pressed: 'create' })],
    [260, (s) => ({ ...s, pressed: null, scene: 'editor', cursor: 'compile' })],
    [1100, (s) => ({ ...s, pressed: 'compile' })],
    [240, (s) => ({ ...s, pressed: null, compile: 'running' })],
    [1700, (s) => ({ ...s, compile: 'done', pdf: true })],
    [900, (s) => ({ ...s, cursor: 'download' })],
    [700, (s) => ({ ...s, ping: true, pressed: 'download' })],
    [300, (s) => ({ ...s, pressed: null })],
    [2400, (s) => s],
  );
  return steps;
}

/**
 * Demonstration of the hero: the real path of a document, in a browser frame, in a loop — the
 * gallery and its real thumbnails, the wizard and its real questions typed in with fictional
 * answers, the editor with the template's real source, the compilation, then the first page of
 * the compiled PDF and its download button; a CV, then a cover letter, then a thesis. The first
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
    const name = state.cursor === 'field' ? `field-${state.field}` : state.cursor;
    const target = box.querySelector<HTMLElement>(
      `[data-scene="${state.scene}"] [data-target="${name}"]`,
    );
    const frame = box.getBoundingClientRect();
    const rect = target?.getBoundingClientRect();
    // On a field, beside the text being typed (at its right end), never over it.
    const across =
      state.cursor === 'field' ? rect && rect.width - 28 : rect && Math.min(rect.width * 0.6, 80);
    const x = rect ? rect.left - frame.left + (across ?? 0) : frame.width * 0.78;
    const y = rect ? rect.top - frame.top + rect.height * 0.55 : frame.height * 0.82;
    hand.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
  }, [state.cursor, state.field, state.scene, state.doc, short]);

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
  const pdfSrc = (item: DemoDoc) => `${item.pdf}-640.webp`;
  useEffect(() => {
    load(pdfSrc(doc));
    load(pdfSrc(docs[(state.doc + 1) % docs.length]!));
  }, [doc, docs, load, state.doc]);
  useEffect(() => {
    const target = canvas.current;
    if (!target || !state.pdf) return;
    const image = load(pdfSrc(doc));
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
  }, [doc, load, state.pdf]);

  const pressed = (target: Target) => (state.pressed === target ? styles.pressed : undefined);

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

          {/* The wizard: the real questions, the fictional answers typed one by one. */}
          <div className={styles.scene} data-scene="wizard">
            <div className={styles.wizard}>
              <picture className={styles.chosen}>
                <source type="image/avif" srcSet={`${thumbs[doc.thumb]!.src}-180.avif`} />
                <img src={`${thumbs[doc.thumb]!.src}-180.webp`} width={180} height={255} alt="" />
              </picture>
              <div className={styles.form}>
                <p className={styles.formTitle}>{thumbs[doc.thumb]!.name}</p>
                {doc.fields.map((field, index) => (
                  <div key={field.label} className={styles.field}>
                    <span className={styles.fieldLabel}>{field.label}</span>
                    <span
                      className={state.field === index ? styles.inputOn : styles.input}
                      data-target={`field-${index}`}
                    >
                      {field.value.slice(0, state.typed[index] ?? 0)}
                      {state.field === index && <i className={styles.caret} />}
                    </span>
                  </div>
                ))}
                <div className={styles.formEnd}>
                  {doc.photo && (
                    <span className={state.photo ? styles.photoOn : styles.photo}>
                      {state.photo ? (
                        // The drawn silhouette of the CV templates (no real person), a static file.
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          className={styles.photoImage}
                          src="/home/docs/photo-96.webp"
                          width={96}
                          height={128}
                          alt=""
                        />
                      ) : (
                        <ImagePlus size={16} strokeWidth={1.75} />
                      )}
                      <span>{labels.photo}</span>
                    </span>
                  )}
                  <span
                    className={`${styles.create} ${pressed('create') ?? ''}`}
                    data-target="create"
                  >
                    {doc.create}
                  </span>
                </div>
              </div>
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
