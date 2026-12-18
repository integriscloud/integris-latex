'use client';

import { FileText } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  type DemoFrame,
  type DemoScreen,
  DemoWizard,
  finalFrame,
  wizardFrames,
} from '../home/DemoWizard';
import styles from './auth-demo.module.css';

export interface AuthDemoProps {
  /** Description of the whole demonstration (it is a picture for screen readers). */
  label: string;
  /** "Précédent" and "Suivant" of the wizards. */
  previous: string;
  next: string;
  /** Each document: a few screens of its wizard, then its compiled page (public/home/docs). */
  docs: readonly { name: string; screens: readonly DemoScreen[]; page: string }[];
}

type Step = { doc: number; frame: DemoFrame | null; delay: number };

/** A document after the other: its wizard's screens filled in, then its PDF page; in a loop. */
function stepsOf(docs: AuthDemoProps['docs']): Step[] {
  const steps: Step[] = [];
  docs.forEach((doc, index) => {
    for (const [delay, frame] of wizardFrames(doc.screens, { pace: 0.8 })) {
      steps.push({ doc: index, frame, delay });
    }
    steps.push({ doc: index, frame: finalFrame(doc.screens), delay: 500 });
    // The compiled page, then the next document.
    steps.push({ doc: index, frame: null, delay: 300 });
    steps.push({ doc: index, frame: null, delay: 2600 });
  });
  return steps;
}

/**
 * The light version of the home page's demonstration: the real screens of the wizards (the
 * home page's DemoWizard, with its labels and fictional answers), then the page compiled from
 * the same answers, in a small frame; paused while the tab is hidden.
 */
export function AuthDemoPlayer({ previous, next, docs }: AuthDemoProps) {
  const [steps] = useState(() => stepsOf(docs));
  const [at, setAt] = useState(0);
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    const update = () => setVisible(document.visibilityState === 'visible');
    document.addEventListener('visibilitychange', update);
    return () => document.removeEventListener('visibilitychange', update);
  }, []);

  useEffect(() => {
    if (!visible) return;
    const timer = window.setTimeout(
      () => setAt((index) => (index + 1) % steps.length),
      steps[(at + 1) % steps.length]!.delay,
    );
    return () => window.clearTimeout(timer);
  }, [at, visible, steps]);

  const step = steps[at]!;
  const doc = docs[step.doc]!;
  const frame = step.frame;
  const screen = frame ? doc.screens[Math.min(frame.screen, doc.screens.length - 1)]! : null;

  return (
    <div className={styles.frame}>
      <div className={styles.bar}>
        <span className={styles.lights}>
          <i />
          <i />
          <i />
        </span>
        <span className={styles.title}>
          <FileText size={12} strokeWidth={2} />
          {doc.name}
        </span>
      </div>
      <div className={styles.stage}>
        {screen && frame ? (
          <div key={`${step.doc}-${frame.screen}`} className={styles.scene}>
            <DemoWizard screen={screen} frame={frame} labels={{ previous, next }} />
          </div>
        ) : (
          <div key={`${step.doc}-pdf`} className={`${styles.scene} ${styles.pdf}`}>
            {/* The page compiled from the same fictional answers (public/home/docs). */}
            <picture>
              <source type="image/avif" srcSet={`${doc.page}-320.avif`} />
              <img src={`${doc.page}-320.webp`} width={320} height={453} alt="" />
            </picture>
          </div>
        )}
      </div>
    </div>
  );
}
