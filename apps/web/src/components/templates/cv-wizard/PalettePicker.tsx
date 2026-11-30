'use client';

import {
  CV_PALETTES,
  type CvPalette,
  paletteColors,
  paletteReadability,
  type CvPresetPalette,
} from '@integris/shared';
import { Alert, Button, ColorField } from '@integris/ui';
import { Check } from 'lucide-react';
import { useTranslations } from 'next-intl';
import styles from './cv-wizard.module.css';

export interface PalettePickerProps {
  value: CvPalette;
  onChange: (palette: CvPalette) => void;
}

/** Two colours side by side, drawn in SVG (no inline style). */
function Swatch({
  primary,
  accent,
  selected,
}: {
  primary: string;
  accent: string;
  selected: boolean;
}) {
  return (
    <span className={styles.swatch} aria-hidden="true">
      <svg viewBox="0 0 48 32" width="48" height="32" focusable="false">
        <rect width="32" height="32" fill={`#${primary}`} />
        <rect x="32" width="16" height="32" fill={`#${accent}`} />
      </svg>
      {selected && <Check className={styles.swatchCheck} size={18} strokeWidth={1.75} />}
    </span>
  );
}

/**
 * Twelve preset palettes and a custom one (main colour and accent), with the readability check:
 * a colour that fails gets a warning and the nearest readable shade, applied in one tap; the user
 * may keep their own colour.
 */
export function PalettePicker({ value, onChange }: PalettePickerProps) {
  const t = useTranslations('CvWizard');
  const custom = value.kind === 'custom';
  const colors = paletteColors(value);
  const readability = custom ? paletteReadability(colors) : null;
  const choose = (id: CvPresetPalette) => onChange({ kind: 'preset', id });
  const setCustom = (part: 'primary' | 'accent', hex: string) =>
    onChange({ kind: 'custom', ...colors, [part]: hex });

  return (
    <fieldset className={styles.fieldset}>
      <legend className={styles.legend}>{t('style.palette')}</legend>
      <div className={styles.palettes}>
        {CV_PALETTES.map((palette) => {
          const selected = value.kind === 'preset' && value.id === palette.id;
          return (
            <label key={palette.id} className={styles.palette}>
              <input
                type="radio"
                name="palette"
                className={styles.radio}
                checked={selected}
                onChange={() => choose(palette.id)}
              />
              <Swatch primary={palette.primary} accent={palette.accent} selected={selected} />
              <span className={styles.paletteName}>{t(`palettes.${palette.id}`)}</span>
            </label>
          );
        })}
        <label className={styles.palette}>
          <input
            type="radio"
            name="palette"
            className={styles.radio}
            checked={custom}
            onChange={() => onChange({ kind: 'custom', ...colors })}
          />
          <Swatch primary={colors.primary} accent={colors.accent} selected={custom} />
          <span className={styles.paletteName}>{t('palettes.perso')}</span>
        </label>
      </div>
      {custom && readability && (
        <div className={styles.custom}>
          <ColorField
            label={t('style.primary')}
            hexLabel={t('style.hex')}
            help={t('style.primaryHelp')}
            value={colors.primary}
            onChange={(hex) => setCustom('primary', hex)}
          />
          {!readability.primary.readable && (
            <Alert tone="warning">
              <p>{t('style.unreadable', { color: t('style.primary') })}</p>
              <Button
                type="button"
                variant="secondary"
                onClick={() => setCustom('primary', readability.primary.suggestion)}
              >
                {t('style.useShade', { hex: `#${readability.primary.suggestion}` })}
              </Button>
            </Alert>
          )}
          <ColorField
            label={t('style.accent')}
            hexLabel={t('style.hex')}
            help={t('style.accentHelp')}
            value={colors.accent}
            onChange={(hex) => setCustom('accent', hex)}
          />
          {!readability.accent.readable && (
            <Alert tone="warning">
              <p>{t('style.unreadable', { color: t('style.accent') })}</p>
              <Button
                type="button"
                variant="secondary"
                onClick={() => setCustom('accent', readability.accent.suggestion)}
              >
                {t('style.useShade', { hex: `#${readability.accent.suggestion}` })}
              </Button>
            </Alert>
          )}
        </div>
      )}
    </fieldset>
  );
}
