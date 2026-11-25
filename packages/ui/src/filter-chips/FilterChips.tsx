import { Check } from 'lucide-react';
import styles from './filter-chips.module.css';

export interface FilterChipsProps<T extends string> {
  /** Accessible name of the group, e.g. "Catégories de modèles". */
  label: string;
  items: readonly { id: T; label: string }[];
  value: T;
  onChange: (id: T) => void;
}

/**
 * One filter among a few, as toggle buttons that wrap on small screens (never cut like tabs).
 * The chosen one carries a check icon.
 */
export function FilterChips<T extends string>({
  label,
  items,
  value,
  onChange,
}: FilterChipsProps<T>) {
  return (
    <div className={styles.group} role="group" aria-label={label}>
      {items.map((item) => {
        const selected = item.id === value;
        return (
          <button
            key={item.id}
            type="button"
            className={styles.chip}
            aria-pressed={selected}
            onClick={() => onChange(item.id)}
          >
            {selected && <Check size={16} strokeWidth={1.75} aria-hidden="true" />}
            {item.label}
          </button>
        );
      })}
    </div>
  );
}
