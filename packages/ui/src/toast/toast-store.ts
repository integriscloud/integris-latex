/** A short notification after an action (saved, copied, deleted…). */
export interface ToastMessage {
  id: number;
  tone: 'success' | 'error' | 'info';
  text: string;
}

type Listener = () => void;

let messages: readonly ToastMessage[] = [];
let next = 1;
const listeners = new Set<Listener>();
const emit = () => listeners.forEach((listener) => listener());

/** At most this many on screen; the oldest goes first. */
const MAX_SHOWN = 3;

/**
 * Shows a notification in the page's Toaster: `toast('success', t('saved'))`. Returns its id.
 * Nothing happens without a Toaster (server rendering, tests of a component alone).
 */
export function toast(tone: ToastMessage['tone'], text: string): number {
  const id = next++;
  messages = [...messages, { id, tone, text }].slice(-MAX_SHOWN);
  emit();
  return id;
}

export function dismissToast(id: number): void {
  messages = messages.filter((message) => message.id !== id);
  emit();
}

export function subscribeToasts(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export const toastsSnapshot = (): readonly ToastMessage[] => messages;
const EMPTY: readonly ToastMessage[] = [];
export const toastsServerSnapshot = (): readonly ToastMessage[] => EMPTY;
