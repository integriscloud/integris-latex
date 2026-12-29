import { type RefObject, useEffect } from 'react';

/**
 * Closes an open menu on Escape or on a pointer down outside `root` (and outside `also`: a panel
 * rendered elsewhere in the document, in a portal).
 */
export function useDismiss(
  root: RefObject<HTMLElement | null>,
  open: boolean,
  close: () => void,
  also?: RefObject<HTMLElement | null>,
): void {
  useEffect(() => {
    if (!open) return;
    const inside = (target: Node) =>
      Boolean(root.current?.contains(target) || also?.current?.contains(target));
    const onEvent = (event: Event) => {
      if (event instanceof KeyboardEvent ? event.key === 'Escape' : !inside(event.target as Node)) {
        close();
      }
    };
    document.addEventListener('keydown', onEvent);
    document.addEventListener('pointerdown', onEvent);
    return () => {
      document.removeEventListener('keydown', onEvent);
      document.removeEventListener('pointerdown', onEvent);
    };
  }, [root, also, open, close]);
}
