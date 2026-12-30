import { type RefObject, useLayoutEffect } from 'react';

/** Space kept between the button and its panel, and between the panel and the screen edges. */
const GAP = 4;
const MARGIN = 8;

/**
 * Keeps an open panel (`position: fixed`, see menu-panel.module.css) against its button: under
 * it, or above it when there is more room there than below; aligned on the button's right edge
 * (`end`) or left edge (`start`), always inside the screen. Its height is capped to the room on
 * that side, where it scrolls. Placed again when the page or a pane scrolls, the window is
 * resized or the panel changes size.
 *
 * Sets `--panel-top`, `--panel-left`, `--panel-max-height` and `data-side` ("top" or "bottom").
 */
export function useAnchoredPanel(
  anchor: RefObject<HTMLElement | null>,
  panel: RefObject<HTMLElement | null>,
  open: boolean,
  align: 'start' | 'end' = 'end',
): void {
  useLayoutEffect(() => {
    if (!open || !anchor.current || !panel.current) return;
    const button = anchor.current;
    const element = panel.current;
    const place = () => {
      const rect = button.getBoundingClientRect();
      const below = window.innerHeight - rect.bottom - GAP - MARGIN;
      const above = rect.top - GAP - MARGIN;
      const height = element.scrollHeight;
      const down = height <= below || below >= above;
      const room = Math.max(0, down ? below : above);
      const shown = Math.min(height, room);
      const width = element.offsetWidth;
      const left = align === 'end' ? rect.right - width : rect.left;
      element.setAttribute('data-side', down ? 'bottom' : 'top');
      element.style.setProperty('--panel-max-height', `${room}px`);
      element.style.setProperty(
        '--panel-top',
        `${down ? rect.bottom + GAP : rect.top - GAP - shown}px`,
      );
      element.style.setProperty(
        '--panel-left',
        `${Math.max(MARGIN, Math.min(left, window.innerWidth - width - MARGIN))}px`,
      );
    };
    place();
    const resize = new ResizeObserver(place);
    resize.observe(element);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      resize.disconnect();
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [anchor, panel, open, align]);
}
