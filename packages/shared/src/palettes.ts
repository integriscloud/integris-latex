import { z } from 'zod';

// Colours of the wizard v2 (docs/spec.md, "Lot Perfectionnement V1", point 3 bis): twelve preset
// palettes, each a main colour and an accent, or a custom pair picked by the user, with a
// readability check of the text laid on the coloured backgrounds.

/** Smallest contrast of a text on a coloured background (WCAG AA, normal text). */
export const MIN_TEXT_CONTRAST = 4.5;

/** Colour as written in LaTeX (`\definecolor{…}{HTML}{1F5E3B}`): six hex digits, upper case. */
export const hexColorSchema = z
  .string()
  .regex(/^#?[0-9A-Fa-f]{6}$/)
  .transform((value) => value.replace('#', '').toUpperCase());

export interface PresetPalette {
  id: string;
  fr: string;
  en: string;
  /** Background of white text, and colour of titles on the white page. */
  primary: string;
  /** Rules, bullets and highlights; its text is black or white, whichever reads better. */
  accent: string;
}

export const CV_PALETTES = [
  { id: 'vertor', fr: 'Vert et or', en: 'Green and gold', primary: '184A34', accent: 'B38A30' },
  { id: 'nuit', fr: 'Bleu nuit', en: 'Midnight blue', primary: '1C2B4B', accent: '3D7AB6' },
  { id: 'bordeaux', fr: 'Bordeaux', en: 'Burgundy', primary: '6B1D2F', accent: 'B08A45' },
  {
    id: 'noiretblanc',
    fr: 'Noir et blanc',
    en: 'Black and white',
    primary: '1A1A1A',
    accent: '767676',
  },
  {
    id: 'terre',
    fr: 'Terre cuite et sable',
    en: 'Terracotta and sand',
    primary: '8A3B22',
    accent: 'D9B382',
  },
  {
    id: 'canard',
    fr: 'Bleu canard et corail',
    en: 'Teal and coral',
    primary: '0E5A64',
    accent: 'E07A5F',
  },
  { id: 'prune', fr: 'Prune et rose', en: 'Plum and pink', primary: '5B2A4E', accent: 'D48BA6' },
  {
    id: 'olive',
    fr: 'Olive et moutarde',
    en: 'Olive and mustard',
    primary: '4F5B1F',
    accent: 'D1A429',
  },
  {
    id: 'ardoise',
    fr: 'Ardoise et cuivre',
    en: 'Slate and copper',
    primary: '2F3E4C',
    accent: 'B87333',
  },
  { id: 'indigo', fr: 'Indigo et ciel', en: 'Indigo and sky', primary: '2E2A6B', accent: '6FA8DC' },
  { id: 'sahel', fr: 'Ocre et brun', en: 'Ochre and brown', primary: '5C3A1E', accent: 'C8862A' },
  {
    id: 'cacao',
    fr: 'Cacao et caramel',
    en: 'Cocoa and caramel',
    primary: '4A2C21',
    accent: 'C08A55',
  },
] as const satisfies readonly PresetPalette[];

export type CvPresetPalette = (typeof CV_PALETTES)[number]['id'];
export const CV_PALETTE_IDS = CV_PALETTES.map((palette) => palette.id) as [
  CvPresetPalette,
  ...CvPresetPalette[],
];
/** The custom palette: a main colour and an accent picked in the wizard. */
export const CUSTOM_PALETTE = 'perso';

/** Palette of a CV: a preset, or the custom pair. */
export const cvPaletteSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('preset'), id: z.enum(CV_PALETTE_IDS) }),
  z.object({ kind: z.literal('custom'), primary: hexColorSchema, accent: hexColorSchema }),
]);
export type CvPalette = z.infer<typeof cvPaletteSchema>;
export const DEFAULT_CV_PALETTE: CvPalette = { kind: 'preset', id: 'vertor' };

export function presetPalette(id: string): (typeof CV_PALETTES)[number] | undefined {
  return CV_PALETTES.find((palette) => palette.id === id);
}

/** Main colour and accent of a palette, as six hex digits. */
export function paletteColors(palette: CvPalette): { primary: string; accent: string } {
  if (palette.kind === 'custom') return { primary: palette.primary, accent: palette.accent };
  const preset = presetPalette(palette.id) ?? CV_PALETTES[0];
  return { primary: preset.primary, accent: preset.accent };
}

const WHITE = 'FFFFFF';
/** Dark text of the CVs, the black of "black or white". */
export const DARK_TEXT = '1A1A1A';

type Rgb = [number, number, number];

function rgbOf(hex: string): Rgb {
  const value = Number.parseInt(hex.replace('#', ''), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

function hexOf(rgb: Rgb): string {
  return rgb
    .map((channel) =>
      Math.round(Math.min(255, Math.max(0, channel)))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')
    .toUpperCase();
}

const toLinear = (channel: number) => {
  const c = channel / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
const fromLinear = (c: number) =>
  255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * Math.max(0, c) ** (1 / 2.4) - 0.055);

/** Relative luminance (WCAG 2). */
export function luminance(hex: string): number {
  const [r, g, b] = rgbOf(hex).map(toLinear) as Rgb;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Contrast ratio of two colours, from 1 to 21. */
export function contrastRatio(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (light + 0.05) / (dark + 0.05);
}

/** Text laid on a background: black or white, whichever has the higher contrast. */
export function textOn(background: string): 'white' | 'black' {
  return contrastRatio(background, WHITE) >= contrastRatio(background, DARK_TEXT)
    ? 'white'
    : 'black';
}

function toOklch(hex: string): [number, number, number] {
  const [r, g, b] = rgbOf(hex).map(toLinear) as Rgb;
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return [L, Math.hypot(A, B), Math.atan2(B, A)];
}

function fromOklch([L, C, h]: [number, number, number]): string {
  const A = C * Math.cos(h);
  const B = C * Math.sin(h);
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
  const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
  const s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
  return hexOf([
    fromLinear(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    fromLinear(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    fromLinear(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  ]);
}

/**
 * Nearest shade of a colour (same hue and chroma, lightness changed) that passes the check, or the
 * colour itself when it passes. `passes` tells whether a shade reads well enough.
 */
function nearestShade(hex: string, passes: (shade: string) => boolean): string {
  const color = hex.toUpperCase();
  if (passes(color)) return color;
  const [L, C, h] = toOklch(color);
  // The closest passing lightness, darker or lighter, searched by small steps then bisection.
  const search = (direction: 1 | -1): { shade: string; distance: number } | null => {
    let failing = L;
    for (let step = 1; step <= 100; step += 1) {
      const lightness = L + (direction * step) / 100;
      if (lightness < 0 || lightness > 1) return null;
      if (passes(fromOklch([lightness, C, h]))) {
        let low = failing;
        let high = lightness;
        for (let round = 0; round < 20; round += 1) {
          const middle = (low + high) / 2;
          if (passes(fromOklch([middle, C, h]))) high = middle;
          else low = middle;
        }
        return { shade: fromOklch([high, C, h]), distance: Math.abs(high - L) };
      }
      failing = lightness;
    }
    return null;
  };
  const found = [search(-1), search(1)].filter((item) => item !== null);
  found.sort((a, b) => a.distance - b.distance);
  return found[0]?.shade ?? (L < 0.5 ? '000000' : WHITE);
}

/** The main colour carries white text and colours titles on the white page. */
export function primaryReadable(hex: string): boolean {
  return contrastRatio(hex, WHITE) >= MIN_TEXT_CONTRAST;
}

/** The accent carries black or white text, whichever reads better. */
export function accentReadable(hex: string): boolean {
  return contrastRatio(hex, textOn(hex) === 'white' ? WHITE : DARK_TEXT) >= MIN_TEXT_CONTRAST;
}

/** Readability of a palette, with the nearest readable shade of each colour that fails. */
export function paletteReadability(colors: { primary: string; accent: string }): {
  primary: { readable: boolean; suggestion: string };
  accent: { readable: boolean; suggestion: string };
} {
  return {
    primary: {
      readable: primaryReadable(colors.primary),
      suggestion: nearestShade(colors.primary, primaryReadable),
    },
    accent: {
      readable: accentReadable(colors.accent),
      suggestion: nearestShade(colors.accent, accentReadable),
    },
  };
}
