import { Gift } from 'lucide-react';
import styles from './offer-banner.module.css';

/** A highlighted offer above the plans (e.g. the welcome offer of the closed beta). */
export function OfferBanner({ text }: { text: string }) {
  return (
    <p className={styles.banner}>
      <Gift size={24} strokeWidth={1.75} aria-hidden="true" className={styles.icon} />
      {text}
    </p>
  );
}
