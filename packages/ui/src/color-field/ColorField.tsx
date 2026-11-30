'use client';

import { useId } from 'react';
import styles from './color-field.module.css';

export interface ColorFieldProps {
  label: string;
  /** Six hex digits, with or without "#". */
  value: string;
  onChange: (value: string) => void;
  /** Accessible name of the hex text box, e.g. "Code hexadécimal". */
  hexLabel: string;
  help?: string;
}

const HEX = /^#?[0-9A-Fa-f]{6}$/;

/** A colour: the system colour picker and its hex code, kept in step. */
export function ColorField({ label, value, onChange, hexLabel, help }: ColorFieldProps) {
  const id = useId();
  const hex = `#${value.replace('#', '').toUpperCase()}`;
  return (
    <div className={styles.field}>
      <label className={styles.label} htmlFor={`${id}-picker`}>
        {label}
      </label>
      <div className={styles.row}>
        <input
          id={`${id}-picker`}
          className={styles.picker}
          type="color"
          value={HEX.test(hex) ? hex.toLowerCase() : '#000000'}
          aria-describedby={help ? `${id}-help` : undefined}
          onChange={(event) => onChange(event.target.value.replace('#', '').toUpperCase())}
        />
        <input
          className={styles.hex}
          type="text"
          inputMode="text"
          spellCheck={false}
          autoComplete="off"
          maxLength={7}
          aria-label={`${label} · ${hexLabel}`}
          defaultValue={hex}
          key={hex}
          onBlur={(event) => {
            if (HEX.test(event.target.value)) {
              onChange(event.target.value.replace('#', '').toUpperCase());
            } else {
              event.target.value = hex;
            }
          }}
        />
      </div>
      {help && (
        <p className={styles.help} id={`${id}-help`}>
          {help}
        </p>
      )}
    </div>
  );
}
