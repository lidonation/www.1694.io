import { Noto_Serif_SC, Noto_Sans_SC } from 'next/font/google';

const serif = Noto_Serif_SC({
  weight: ['400', '600'],
  style: 'normal',
  display: 'swap',
  adjustFontFallback: false,
  preload: false,
  variable: '--font-noto-serif-sc',
});

const sans = Noto_Sans_SC({
  weight: ['400', '600'],
  style: 'normal',
  display: 'swap',
  adjustFontFallback: false,
  preload: false,
  variable: '--font-noto-sans-sc',
});

export const fontVariables = `${serif.variable} ${sans.variable}`;
