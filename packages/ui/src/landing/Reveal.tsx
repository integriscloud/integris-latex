import type { ReactNode } from 'react';
import reveal from './reveal.module.css';

/** A block that rises into view while scrolling (see LandingMotion); plain without motion. */
export function Reveal({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={[reveal.item, className].filter(Boolean).join(' ')} data-reveal>
      {children}
    </div>
  );
}
