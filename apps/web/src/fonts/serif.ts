import localFont from 'next/font/local';

// Titles (see fonts.ts). Imported by the site layout only, never by the editor. Every title is set
// at weight 600: one static instance of the variable font, in two parts like the UI face (README.md;
// next/font only takes literal options) — the core (48 KB) preloaded, the extended part fetched
// only when a page uses one of its characters. Another weight asked of this face is drawn with
// this one.

const sourceSerif4Core = localFont({
  src: './SourceSerif4-SemiBold-core.woff2',
  weight: '600',
  style: 'normal',
  display: 'swap',
  adjustFontFallback: 'Times New Roman',
  declarations: [
    {
      prop: 'unicode-range',
      value: 'U+0020-007E, U+00A0-017F, U+2000-206F, U+20AC, U+2122, U+2212, U+FEFF, U+FFFD',
    },
  ],
  variable: '--font-source-serif-4',
});

const sourceSerif4Extended = localFont({
  src: './SourceSerif4-SemiBold-ext.woff2',
  weight: '600',
  style: 'normal',
  display: 'swap',
  preload: false,
  adjustFontFallback: false,
  declarations: [
    {
      prop: 'unicode-range',
      value:
        'U+0180-036F, U+1D00-1DBF, U+1E00-1EFF, U+20A0-20AB, U+20AD-20C0, U+2113, U+2191, U+2193, U+2215, U+2C60-2C7F, U+A720-A7FF',
    },
  ],
  variable: '--font-source-serif-4-ext',
});

/** Classes of the title face (both parts) for <html>. */
export const sourceSerif4 = {
  variable: `${sourceSerif4Core.variable} ${sourceSerif4Extended.variable}`,
};
