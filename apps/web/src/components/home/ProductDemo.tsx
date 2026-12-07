'use client';

import { CircleCheck, MessageSquareText, Play, TriangleAlert } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import styles from './product-demo.module.css';

/** Texts of the demonstration, in the language of the page (next-intl, home page). */
export interface ProductDemoLabels {
  /** Accessible description of the whole animation (it is decorative otherwise). */
  label: string;
  fileName: string;
  compile: string;
  compiling: string;
  compiled: string;
  errorTitle: string;
  errorText: string;
  /** Lines of the document typed in the editor; `typo` holds the mistyped command. */
  lines: { title: string; intro: string; section: string; result: string };
  reviewer: string;
  comment: string;
}

/**
 * Steps of the loop, in order, with their duration in milliseconds. Typing advances one
 * character per tick; the other steps only change classes (opacity and transform transitions).
 */
const STEPS = [
  ['type', 0],
  ['compile', 1400],
  ['error', 3200],
  ['fix', 1600],
  ['recompile', 1200],
  ['fixed', 1800],
  ['comment', 3800],
  ['rest', 900],
] as const;
type Step = (typeof STEPS)[number][0];
const TYPE_MS = 45;

/** The typed source: the section command is mistyped until the "fix" step. */
function source(labels: ProductDemoLabels, fixed: boolean): string[] {
  return [
    '\\documentclass{article}',
    '\\begin{document}',
    `\\title{${labels.lines.title}}`,
    '\\maketitle',
    labels.lines.intro,
    `\\${fixed ? 'section' : 'secton'}{${labels.lines.section}}`,
    labels.lines.result,
    '\\end{document}',
  ];
}

/**
 * Animation of the home page (docs/spec.md, "Page d'accueil animée"): a .tex file typed in the
 * editor, compiled, its PDF, an error fixed and compiled again, then a review comment. Drawn
 * with HTML and CSS (no video), in a loop, paused off screen; with "reduce motion", the last
 * picture only. Hidden on phones by its parent (no timer runs then).
 */
export function ProductDemo({ labels }: { labels: ProductDemoLabels }) {
  const root = useRef<HTMLDivElement>(null);
  const [step, setStep] = useState<Step>('type');
  const [typed, setTyped] = useState(0);
  const [still, setStill] = useState(false);
  const [running, setRunning] = useState(false);

  // "Reduce motion": the last picture, nothing moves.
  const shown: Step = still ? 'comment' : step;
  const fixed =
    shown === 'fix' ||
    shown === 'recompile' ||
    shown === 'fixed' ||
    shown === 'comment' ||
    shown === 'rest';
  const lines = source(labels, fixed);
  const total = lines.reduce((sum, line) => sum + line.length + 1, 0);

  // Runs only when shown, on screen, in a visible tab, and without "reduce motion".
  useEffect(() => {
    const element = root.current;
    if (!element) return;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let onScreen = false;
    const update = () => {
      const shown = element.offsetParent !== null;
      setStill(motion.matches);
      setRunning(shown && onScreen && !motion.matches && document.visibilityState === 'visible');
    };
    const observer = new IntersectionObserver(([entry]) => {
      onScreen = Boolean(entry?.isIntersecting);
      update();
    });
    observer.observe(element);
    motion.addEventListener('change', update);
    document.addEventListener('visibilitychange', update);
    window.addEventListener('resize', update);
    update();
    return () => {
      observer.disconnect();
      motion.removeEventListener('change', update);
      document.removeEventListener('visibilitychange', update);
      window.removeEventListener('resize', update);
    };
  }, []);

  useEffect(() => {
    if (!running) return;
    if (step === 'type') {
      if (typed >= total) {
        const timer = setTimeout(() => setStep('compile'), 500);
        return () => clearTimeout(timer);
      }
      const timer = setTimeout(() => setTyped((count) => count + 1), TYPE_MS);
      return () => clearTimeout(timer);
    }
    const index = STEPS.findIndex(([name]) => name === step);
    const timer = setTimeout(() => {
      const next = STEPS[(index + 1) % STEPS.length]![0];
      if (next === 'type') setTyped(0);
      setStep(next);
    }, STEPS[index]![1]);
    return () => clearTimeout(timer);
  }, [running, step, typed, total]);

  // The PDF shows the section as a heading once compiled again after the fix.
  const showFixed = fixed && shown !== 'fix';
  const visibleLines = still || shown !== 'type' ? lines : typedLines(lines, typed);
  const pdfShown = shown !== 'type' && shown !== 'compile';
  const errorShown = shown === 'error' || shown === 'fix';
  const busy = shown === 'compile' || shown === 'recompile';

  return (
    <div ref={root} className={styles.demo} role="img" aria-label={labels.label}>
      <div className={styles.window} aria-hidden="true">
        <div className={styles.bar}>
          <span className={styles.dots}>
            <i />
            <i />
            <i />
          </span>
          <span className={styles.file}>{labels.fileName}</span>
          <span className={styles.compile} data-busy={busy || undefined}>
            {busy ? (
              <span className={styles.spinner} />
            ) : (
              <Play size={14} strokeWidth={1.75} aria-hidden="true" />
            )}
            {busy ? labels.compiling : labels.compile}
          </span>
        </div>
        <div className={styles.panes}>
          <pre className={styles.code}>
            {visibleLines.map((line, index) => (
              <span
                key={index}
                className={styles.line}
                data-error={(errorShown && index === 5) || undefined}
                data-fixed={(shown === 'fix' && index === 5) || undefined}
              >
                <span className={styles.number}>{index + 1}</span>
                <Highlighted text={line} />
                {shown === 'type' && !still && index === visibleLines.length - 1 && (
                  <span className={styles.caret} />
                )}
              </span>
            ))}
          </pre>
          <div className={styles.paper} data-shown={pdfShown || undefined}>
            <p className={styles.pdfTitle}>{labels.lines.title}</p>
            <p className={styles.pdfText}>{labels.lines.intro}</p>
            <p className={styles.pdfSection} data-fixed={showFixed || undefined}>
              {showFixed ? `1  ${labels.lines.section}` : labels.lines.section}
            </p>
            <p className={styles.pdfText} data-mark={shown === 'comment' || undefined}>
              {labels.lines.result}
            </p>
            <span className={styles.rule} />
            <span className={styles.rule} data-short />
          </div>
        </div>
        <div className={styles.status} data-shown={shown === 'fixed' || undefined}>
          <CircleCheck size={16} strokeWidth={1.75} aria-hidden="true" />
          {labels.compiled}
        </div>
        <div className={styles.error} data-shown={errorShown || undefined}>
          <TriangleAlert size={16} strokeWidth={1.75} aria-hidden="true" />
          <span>
            <strong>{labels.errorTitle}</strong> {labels.errorText}
          </span>
        </div>
        <div className={styles.comment} data-shown={shown === 'comment' || undefined}>
          <span className={styles.avatar}>
            <MessageSquareText size={14} strokeWidth={1.75} aria-hidden="true" />
          </span>
          <span>
            <strong>{labels.reviewer}</strong>
            {labels.comment}
          </span>
        </div>
      </div>
    </div>
  );
}

/** The first `count` characters of the lines (each line ends with a newline). */
function typedLines(lines: string[], count: number): string[] {
  const out: string[] = [];
  let left = count;
  for (const line of lines) {
    if (left <= 0) break;
    out.push(line.slice(0, left));
    left -= line.length + 1;
  }
  return out.length ? out : [''];
}

/** LaTeX colors of the editor: commands, arguments, the rest as text. */
function Highlighted({ text }: { text: string }) {
  const parts = text.split(/(\\[A-Za-z]+|\{[^}]*\}?)/).filter(Boolean);
  return (
    <>
      {parts.map((part, index) =>
        part.startsWith('\\') ? (
          <span key={index} className={styles.command}>
            {part}
          </span>
        ) : part.startsWith('{') ? (
          <span key={index} className={styles.argument}>
            {part}
          </span>
        ) : (
          <span key={index}>{part}</span>
        ),
      )}
    </>
  );
}
