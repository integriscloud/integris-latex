import { describe, expect, it } from 'vitest';
import {
  accentReadable,
  contrastRatio,
  CV_PALETTES,
  cvPaletteSchema,
  MIN_TEXT_CONTRAST,
  paletteReadability,
  primaryReadable,
  textOn,
} from './palettes.js';

describe('palettes', () => {
  it('computes WCAG contrast ratios', () => {
    expect(contrastRatio('000000', 'FFFFFF')).toBeCloseTo(21, 5);
    expect(contrastRatio('FFFFFF', 'FFFFFF')).toBeCloseTo(1, 5);
    expect(contrastRatio('767676', 'FFFFFF')).toBeGreaterThanOrEqual(4.5);
    expect(textOn('184A34')).toBe('white');
    expect(textOn('F2E6C8')).toBe('black');
  });

  it('offers twelve distinct preset palettes, all readable', () => {
    expect(CV_PALETTES).toHaveLength(12);
    expect(new Set(CV_PALETTES.map((palette) => palette.id)).size).toBe(12);
    expect(CV_PALETTES[0].id).toBe('vertor');
    for (const palette of CV_PALETTES) {
      expect(primaryReadable(palette.primary), palette.id).toBe(true);
      expect(accentReadable(palette.accent), palette.id).toBe(true);
    }
  });

  it('proposes the nearest readable shade of a colour that fails', () => {
    // A light green main colour: white text on it is unreadable.
    const result = paletteReadability({ primary: '7FD1A4', accent: 'B38A30' });
    expect(result.primary.readable).toBe(false);
    expect(primaryReadable(result.primary.suggestion)).toBe(true);
    expect(contrastRatio(result.primary.suggestion, 'FFFFFF')).toBeLessThan(
      MIN_TEXT_CONTRAST + 0.3,
    );
    // Same hue: still a green.
    const [r, g, b] = [0, 2, 4].map((i) => parseInt(result.primary.suggestion.slice(i, i + 2), 16));
    expect(g).toBeGreaterThan(r!);
    expect(g).toBeGreaterThan(b!);
    expect(result.accent).toEqual({ readable: true, suggestion: 'B38A30' });
  });

  it('accepts only six-digit colours for the custom palette', () => {
    expect(cvPaletteSchema.parse({ kind: 'custom', primary: '#1f5e3b', accent: 'c9a227' })).toEqual(
      {
        kind: 'custom',
        primary: '1F5E3B',
        accent: 'C9A227',
      },
    );
    expect(
      cvPaletteSchema.safeParse({ kind: 'custom', primary: 'red', accent: 'C9A227' }).success,
    ).toBe(false);
    expect(
      cvPaletteSchema.safeParse({ kind: 'custom', primary: '1F5E3B}', accent: 'C9A227' }).success,
    ).toBe(false);
    expect(cvPaletteSchema.safeParse({ kind: 'preset', id: 'rose' }).success).toBe(false);
  });
});
