import { Noto_Serif_JP, Noto_Sans_JP } from 'next/font/google';

const serif = Noto_Serif_JP({
  weight: ['400', '600'],
  style: 'normal',
  display: 'swap',
  adjustFontFallback: false,
  preload: false,
  variable: '--font-noto-serif-jp',
});

const sans = Noto_Sans_JP({
  weight: ['400', '600'],
  style: 'normal',
  display: 'swap',
  adjustFontFallback: false,
  preload: false,
  variable: '--font-noto-sans-jp',
});

export const fontVariables = `${serif.variable} ${sans.variable}`;
