'use client';

import { CommentCard, SubmissionStatusBadge, type SubmissionStatusName } from '@integris/ui';
import { Check, Clock, FileText, Lock } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import styles from './supervision-demo.module.css';

export interface SupervisionDemoProps {
  /** Statuses of a submission, in order, with their real names (Submissions.status). */
  statuses: readonly { key: SubmissionStatusName; label: string }[];
  timelineLabel: string;
  mock: {
    label: string;
    title: string;
    version: string;
    reviewer: string;
    text: { before: string; marked: string; after: string };
    comment: { author: string; initials: string; time: string; body: string };
    locked: string;
    waiting: string;
  };
}

/**
 * The supervision section: the statuses of a submission as a timeline that moves forward while
 * the section scrolls by, beside a mock-up made of the app's own components — a submission with
 * its status badge, its text, then the supervisor's comment in the text (feedback sent), then the
 * files locked (validated). With "reduce motion", the last step, still.
 */
export function SupervisionDemo({ statuses, timelineLabel, mock }: SupervisionDemoProps) {
  const root = useRef<HTMLDivElement>(null);
  // The last step in the server HTML: complete without JavaScript.
  const [step, setStep] = useState(statuses.length - 1);

  useEffect(() => {
    const element = root.current;
    if (!element) return;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      const box = element.getBoundingClientRect();
      const view = window.innerHeight;
      // From the top of the block at 85 % of the screen to its bottom at 60 %.
      const progress = (view * 0.85 - box.top) / (box.height + view * 0.25);
      const index = Math.floor(Math.min(Math.max(progress, 0), 0.999) * statuses.length);
      setStep(index);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    frame = requestAnimationFrame(update);
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      cancelAnimationFrame(frame);
    };
  }, [statuses.length]);

  const current = statuses[step]!;
  const feedback = statuses.findIndex((status) => status.key === 'FEEDBACK_SENT');
  const validated = statuses.length - 1;

  return (
    <div ref={root} className={styles.layout}>
      <ol className={styles.timeline} aria-label={timelineLabel}>
        {statuses.map((status, index) => (
          <li
            key={status.key}
            className={styles.step}
            data-state={index < step ? 'done' : index === step ? 'current' : 'todo'}
          >
            <span className={styles.dot} aria-hidden="true">
              {index < step || index === validated ? (
                <Check size={16} strokeWidth={2.5} />
              ) : (
                index + 1
              )}
            </span>
            <span className={styles.name}>{status.label}</span>
          </li>
        ))}
      </ol>

      <figure className={styles.mock} aria-label={mock.label}>
        <div className={styles.head}>
          <span className={styles.icon} aria-hidden="true">
            <FileText size={20} strokeWidth={1.75} />
          </span>
          <span className={styles.titles}>
            <span className={styles.title}>{mock.title}</span>
            <span className={styles.meta}>
              {mock.version} · {mock.reviewer}
            </span>
          </span>
          <span className={styles.badge}>
            <SubmissionStatusBadge status={current.key} label={current.label} />
          </span>
        </div>
        <p className={styles.text}>
          {mock.text.before}
          <mark className={step >= feedback ? styles.markOn : styles.mark}>{mock.text.marked}</mark>
          {mock.text.after}
        </p>
        {/* The comment and, before it, the wait for it, in the same place (no shift). */}
        <div className={styles.feedback}>
          <p className={step < feedback ? styles.waitingOn : styles.waiting}>
            <Clock size={16} strokeWidth={2} aria-hidden="true" />
            {mock.waiting}
          </p>
          <div className={step >= feedback ? styles.commentOn : styles.comment}>
            <CommentCard
              quote={mock.text.marked}
              messages={[{ key: 'c', tone: 'accent', ...mock.comment }]}
            />
          </div>
        </div>
        <p className={step >= validated ? styles.lockedOn : styles.locked}>
          <Lock size={16} strokeWidth={2} aria-hidden="true" />
          {mock.locked}
        </p>
      </figure>
    </div>
  );
}
