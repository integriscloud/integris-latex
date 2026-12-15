import styles from './marquee.module.css';

export interface MarqueeProps {
  /** Accessible name of the list (e.g. "Documents you can write"). */
  label: string;
  items: readonly string[];
}

/**
 * A slow band of words that loops, paused on hover and while focused, still (wrapped on several
 * lines) with "reduce motion". The repeated copy that closes the loop is hidden from screen
 * readers.
 */
export function Marquee({ label, items }: MarqueeProps) {
  const row = (hidden: boolean) => (
    <ul
      className={styles.row}
      aria-hidden={hidden || undefined}
      aria-label={hidden ? undefined : label}
    >
      {items.map((item) => (
        <li key={item} className={styles.item}>
          {item}
        </li>
      ))}
    </ul>
  );
  return (
    <div className={styles.band}>
      <div className={styles.track}>
        {row(false)}
        {row(true)}
      </div>
    </div>
  );
}
