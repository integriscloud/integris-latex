import { ArrowRight } from 'lucide-react';
import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactNode, Ref } from 'react';
import styles from './button.module.css';

export type ButtonVariant = 'primary' | 'secondary' | 'accent' | 'ghost' | 'inverse';
export type ButtonSize = 'default' | 'large';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
  /** Action in progress: the button is disabled and announced as busy (label ends with "…"). */
  busy?: boolean;
  /**
   * Label while busy, after a spinner. Both labels take the same place, so the button keeps its
   * width (the wider of the two) and nothing around it moves.
   */
  busyLabel?: ReactNode;
  ref?: Ref<HTMLButtonElement>;
}

export function Button({
  variant = 'primary',
  size = 'default',
  fullWidth = false,
  busy = false,
  busyLabel,
  className,
  type = 'button',
  disabled,
  children,
  ...props
}: ButtonProps) {
  const classes = [
    styles.button,
    styles[variant],
    size === 'large' && styles.large,
    fullWidth && styles.fullWidth,
    className,
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <button
      type={type}
      className={classes}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      {...props}
    >
      {busyLabel === undefined ? (
        children
      ) : (
        <span className={styles.stack}>
          <span className={styles.layer} data-shown={!busy || undefined}>
            {children}
          </span>
          <span className={styles.layer} data-shown={busy || undefined}>
            <span className={styles.spinner} aria-hidden="true" />
            {busyLabel}
          </span>
        </span>
      )}
    </button>
  );
}

export interface ButtonLinkProps extends AnchorHTMLAttributes<HTMLAnchorElement> {
  href: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Show a trailing arrow that slides on hover (main calls to action). */
  arrow?: boolean;
}

/** A link styled as a button, for navigation actions. */
export function ButtonLink({
  variant = 'primary',
  size = 'default',
  arrow = false,
  className,
  children,
  ...props
}: ButtonLinkProps) {
  const classes = [
    styles.button,
    styles[variant],
    size === 'large' && styles.large,
    styles.link,
    className,
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <a className={classes} {...props}>
      {children}
      {arrow && (
        <ArrowRight className={styles.icon} size={20} strokeWidth={1.75} aria-hidden="true" />
      )}
    </a>
  );
}
