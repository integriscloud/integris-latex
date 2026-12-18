'use client';

import { useEffect, useRef } from 'react';
import styles from './auth-layout.module.css';

/** A few LaTeX symbols, decorative (hidden from screen readers). */
const SYMBOLS = ['∑', '\\section', '∫', '{ }', 'π', '\\begin', '√x', '∂'] as const;

/**
 * The symbols of the green panel: they follow the pointer slowly, each by a few pixels more as it
 * is nearer (three depths), on computers only and without "reduce motion". Only CSS variables
 * read by `transform` change, once per frame at most.
 */
export function AuthSymbols() {
  const layer = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const node = layer.current;
    const panel = node?.closest<HTMLElement>('[data-auth-panel]');
    const computer = matchMedia('(min-width: 960px) and (hover: hover) and (pointer: fine)');
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    if (!node || !panel || !computer.matches || motion.matches) return;
    let frame = 0;
    const onPointer = (event: PointerEvent) => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const box = panel.getBoundingClientRect();
        node.style.setProperty(
          '--pointer-x',
          (((event.clientX - box.left) / box.width - 0.5) * 2).toFixed(3),
        );
        node.style.setProperty(
          '--pointer-y',
          (((event.clientY - box.top) / box.height - 0.5) * 2).toFixed(3),
        );
      });
    };
    panel.addEventListener('pointermove', onPointer, { passive: true });
    return () => {
      panel.removeEventListener('pointermove', onPointer);
      cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <div ref={layer} className={styles.symbols} aria-hidden="true">
      {SYMBOLS.map((symbol, index) => (
        <span key={symbol} className={styles.symbol} data-depth={(index % 3) + 1}>
          {symbol}
        </span>
      ))}
    </div>
  );
}
