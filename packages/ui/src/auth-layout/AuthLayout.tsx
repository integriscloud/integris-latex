import { Gift, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { AuthHighlights } from './AuthHighlights';
import { AuthSymbols } from './AuthSymbols';
import styles from './auth-layout.module.css';

export interface AuthFeature {
  icon: LucideIcon;
  title: string;
  text: string;
}

export interface AuthSplitLayoutProps {
  /** Inverted logo: top of the green panel, and of the compact band on phones and tablets. */
  brand: ReactNode;
  title: string;
  text: string;
  /** The strengths of the product, shown one after the other (AuthHighlights). */
  features: readonly AuthFeature[];
  /** Labels of the strengths' dots: "Atout 2 sur 3". */
  featureLabel: (index: number, total: number) => string;
  /** Highlighted offer (the welcome offer at sign-up), in the panel and in the compact band. */
  offer?: ReactNode;
  /** A short demonstration under the strengths, on computers only; loads after the form. */
  showcase?: ReactNode;
  /** Top of the form column, e.g. the language switcher. */
  tools?: ReactNode;
  children: ReactNode;
}

/**
 * Sign-in and sign-up. From 768 px (tablets and computers), the brand panel in deep green on the
 * left — title, strengths that take turns, the offer, a short demonstration (computers), LaTeX
 * symbols that follow the pointer slowly — and the form on the right, centred in the height of
 * the window; the form stays first in the page, for reading and the keyboard. On phones a compact
 * green band (logo, title, offer) sits above the form, without demonstration. The blocks of both
 * columns rise in a short cascade, from CSS: the form is usable at once.
 */
export function AuthSplitLayout({
  brand,
  title,
  text,
  features,
  featureLabel,
  offer,
  showcase,
  tools,
  children,
}: AuthSplitLayoutProps) {
  return (
    <div className={styles.split}>
      <header className={styles.band}>
        <div className={styles.bandTop}>
          {brand}
          {tools && <div className={styles.bandTools}>{tools}</div>}
        </div>
        <p className={styles.bandTitle}>{title}</p>
        {offer}
      </header>
      <main className={styles.main}>
        {tools && <div className={styles.mainTop}>{tools}</div>}
        <div className={styles.mainBody}>
          <div className={styles.panel}>{children}</div>
        </div>
      </main>
      <aside className={styles.aside} data-auth-panel>
        <AuthSymbols />
        <div className={styles.asideInner}>
          <div className={styles.rise}>{brand}</div>
          <div className={`${styles.asideHead} ${styles.rise}`}>
            <p className={styles.asideTitle}>{title}</p>
            <p className={styles.asideText}>{text}</p>
          </div>
          {offer && <div className={styles.rise}>{offer}</div>}
          <div className={styles.rise}>
            <AuthHighlights
              features={features.map(({ icon: Icon, title: name, text: line }) => ({
                icon: <Icon size={20} strokeWidth={1.75} />,
                title: name,
                text: line,
              }))}
              labels={features.map((_, index) => featureLabel(index + 1, features.length))}
            />
          </div>
          {showcase && <div className={`${styles.showcase} ${styles.rise}`}>{showcase}</div>}
        </div>
      </aside>
    </div>
  );
}

/** The offer highlighted in the green panel and band (the welcome offer at sign-up). */
export function AuthOffer({ children }: { children: ReactNode }) {
  return (
    <p className={styles.offerBox}>
      <Gift className={styles.offerIcon} size={20} strokeWidth={1.75} aria-hidden="true" />
      <span>{children}</span>
    </p>
  );
}

export interface AuthPageLayoutProps {
  brand: ReactNode;
  /** Right side of the top bar: links, language switcher, user. */
  barEnd?: ReactNode;
  /** Side column (e.g. the sign-up steps); stacks above the content on small screens. */
  side?: ReactNode;
  narrow?: boolean;
  children: ReactNode;
}

/** Account screens: a light top bar and a centered column, with an optional side column. */
export function AuthPageLayout({ brand, barEnd, side, narrow, children }: AuthPageLayoutProps) {
  return (
    <div className={styles.page}>
      <header className={styles.bar}>
        {brand}
        {barEnd && <div className={styles.barEnd}>{barEnd}</div>}
      </header>
      <main
        className={[styles.content, side && styles.withSide, narrow && styles.narrow]
          .filter(Boolean)
          .join(' ')}
      >
        <div className={styles.column}>{children}</div>
        {side && <aside className={styles.side}>{side}</aside>}
      </main>
    </div>
  );
}

export function AuthHeading({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <div className={styles.heading}>
      <h1 className={styles.title}>{title}</h1>
      {subtitle && <p className={styles.subtitle}>{subtitle}</p>}
    </div>
  );
}

export function AuthCard({ children }: { children: ReactNode }) {
  return <div className={styles.card}>{children}</div>;
}

export function AuthSideSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className={styles.sideTitle}>{title}</h2>
      {children}
    </section>
  );
}
