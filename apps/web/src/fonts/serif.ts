import localFont from 'next/font/local';

// Titles (see fonts.ts). Imported by the site layout only, never by the editor. Every title is set
// at weight 600: one static instance of the variable font (107 KB instead of 454 KB with its
// italic), preloaded. Another weight asked of this face is drawn with this one.

export const sourceSerif4 = localFont({
  src: './SourceSerif4-SemiBold.woff2',
  weight: '600',
  style: 'normal',
  display: 'swap',
  adjustFontFallback: 'Times New Roman',
  variable: '--font-source-serif-4',
});
