import localFont from 'next/font/local';

/**
 * Self-hosted, so no visitor's address reaches a font service (design-system skill). The token
 * stylesheet picks them per language through these variables, and each language's stack holds both:
 * Latin letters and digits on an Arabic page are Inter, an Arabic name on another page is Noto Sans
 * Arabic. Without `adjustFontFallback: false` each variable would also name Arial, right after its
 * own font, and Arial has the letters of both scripts: the second font of the stack never showed.
 */
const inter = localFont({
  src: '../../node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2',
  variable: '--font-inter',
  weight: '100 900',
  display: 'swap',
  adjustFontFallback: false,
});

const notoSansArabic = localFont({
  src: '../../node_modules/@fontsource-variable/noto-sans-arabic/files/noto-sans-arabic-arabic-wght-normal.woff2',
  variable: '--font-noto-sans-arabic',
  weight: '100 900',
  display: 'swap',
  adjustFontFallback: false,
});

export const FONT_VARIABLES = `${inter.variable} ${notoSansArabic.variable}`;
