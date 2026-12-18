'use client';

import { CircleAlert, CircleCheck, Info, X } from 'lucide-react';
import { useEffect, useState, useSyncExternalStore } from 'react';
import {
  dismissToast,
  subscribeToasts,
  type ToastMessage,
  toastsServerSnapshot,
  toastsSnapshot,
} from './toast-store';
import styles from './toast.module.css';

/** Time a notification stays, longer for an error; paused while the pointer or focus is on it. */
const SHOWN_MS = { success: 4500, info: 5500, error: 8000 } as const;

const icons = { success: CircleCheck, error: CircleAlert, info: Info };

function Toast({ message, closeLabel }: { message: ToastMessage; closeLabel: string }) {
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    if (paused) return;
    const timer = window.setTimeout(() => dismissToast(message.id), SHOWN_MS[message.tone]);
    return () => window.clearTimeout(timer);
  }, [paused, message]);
  const Icon = icons[message.tone];
  return (
    <li
      className={`${styles.toast} ${styles[message.tone]}`}
      onPointerEnter={() => setPaused(true)}
      onPointerLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <Icon className={styles.icon} size={20} strokeWidth={1.75} aria-hidden="true" />
      <span className={styles.text}>{message.text}</span>
      <button
        type="button"
        className={styles.close}
        aria-label={closeLabel}
        onClick={() => dismissToast(message.id)}
      >
        <X size={16} strokeWidth={1.75} aria-hidden="true" />
      </button>
    </li>
  );
}

/**
 * Where the notifications appear (once per page, in the root layout): bottom right on
 * computers, bottom and full width on phones. They rise in and are read aloud (errors at once,
 * the others politely); each closes on its own after a few seconds, or with its button.
 */
export function Toaster({ closeLabel, label }: { closeLabel: string; label: string }) {
  const messages = useSyncExternalStore(subscribeToasts, toastsSnapshot, toastsServerSnapshot);
  const errors = messages.filter((message) => message.tone === 'error');
  const others = messages.filter((message) => message.tone !== 'error');
  return (
    <section className={styles.region} aria-label={label}>
      <ol className={styles.list} role="status" aria-live="polite">
        {others.map((message) => (
          <Toast key={message.id} message={message} closeLabel={closeLabel} />
        ))}
      </ol>
      <ol className={styles.list} role="alert" aria-live="assertive">
        {errors.map((message) => (
          <Toast key={message.id} message={message} closeLabel={closeLabel} />
        ))}
      </ol>
    </section>
  );
}
