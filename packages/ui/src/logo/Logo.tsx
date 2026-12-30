import styles from './logo.module.css';

export interface LogoProps {
  /** Product name, translated by the caller. */
  name: string;
  href: string;
  /** Colours of the symbol for green backgrounds, white name. */
  inverted?: boolean;
}

/** Symbol files served by the web app (apps/web/public/brand), traced from the official logo. */
const SYMBOL = '/brand/symbol.svg';
const SYMBOL_ON_GREEN = '/brand/symbol-on-green.svg';
const TEX = 'LaTeX';

/**
 * The product sign: the official symbol followed by the product name, whose final "LaTeX" is set
 * like the TeX logo (small raised A, lowered E). The link is named by `name` as a whole.
 */
export function Logo({ name, href, inverted = false }: LogoProps) {
  const prefix = name.endsWith(TEX) ? name.slice(0, -TEX.length) : null;
  return (
    <a
      className={[styles.logo, inverted && styles.inverted].filter(Boolean).join(' ')}
      href={href}
      aria-label={name}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- a static SVG: nothing to optimize */}
      <img
        className={styles.symbol}
        src={inverted ? SYMBOL_ON_GREEN : SYMBOL}
        width={47}
        height={36}
        alt=""
      />
      <span className={styles.name} aria-hidden="true">
        {prefix === null ? (
          name
        ) : (
          <>
            {prefix}
            <span className={styles.tex}>
              L<span className={styles.texA}>A</span>T<span className={styles.texE}>E</span>X
            </span>
          </>
        )}
      </span>
    </a>
  );
}
