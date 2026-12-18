import localFont from 'next/font/local';

// Self-hosted, subset woff2 files (see README.md). Exposed as CSS variables and plugged
// into the design tokens in app/globals.css. JetBrains Mono (code, SMS code boxes) is not
// preloaded: browsers fetch it only on pages that use it. Source Serif 4 lives in serif.ts so
// that the editor page, which only loads these two faces, never imports it.
// Plus Jakarta Sans comes in two parts (README.md; next/font only takes literal options): the core is preloaded; the extended part,
// without fallback face of its own, is put first in the stack so that its characters find it
// and every other one falls through to the core.

const plusJakartaSansCore = localFont({
  src: './PlusJakartaSans-core.woff2',
  weight: '200 800',
  style: 'normal',
  display: 'swap',
  declarations: [
    {
      prop: 'unicode-range',
      value: 'U+0020-007E, U+00A0-017F, U+2000-206F, U+20AC, U+2122, U+2212, U+FEFF, U+FFFD',
    },
  ],
  variable: '--font-plus-jakarta-sans',
});

const plusJakartaSansExtended = localFont({
  src: './PlusJakartaSans-ext.woff2',
  weight: '200 800',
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
  variable: '--font-plus-jakarta-sans-ext',
});

/** Classes of the UI face (both parts) for <html>. */
export const plusJakartaSans = {
  variable: `${plusJakartaSansCore.variable} ${plusJakartaSansExtended.variable}`,
};

export const jetBrainsMono = localFont({
  src: './JetBrainsMono.woff2',
  weight: '100 800',
  style: 'normal',
  display: 'swap',
  preload: false,
  variable: '--font-jetbrains-mono',
});
