import {
  Source_Serif_4,
  Source_Sans_3,
  Source_Code_Pro,
  Noto_Sans,
} from 'next/font/google';

const serif = Source_Serif_4({
  weight: ['400', '600'],
  style: 'normal',
  subsets: ['latin'],
  display: 'swap',
  adjustFontFallback: false,
  preload: true,
  variable: '--font-source-serif',
});

const sans = Source_Sans_3({
  weight: ['400', '600'],
  style: 'normal',
  subsets: ['latin'],
  display: 'swap',
  adjustFontFallback: false,
  preload: true,
  variable: '--font-source-sans',
});

const mono = Source_Code_Pro({
  weight: ['400', '600'],
  style: 'normal',
  subsets: ['latin'],
  display: 'swap',
  adjustFontFallback: false,
  preload: true,
  variable: '--font-source-code',
});

const ada = Noto_Sans({
  weight: ['400', '600'],
  style: 'normal',
  subsets: ['latin'],
  display: 'swap',
  adjustFontFallback: false,
  preload: false,
  variable: '--font-noto-sans',
});

export const baseFontVariables = [
  serif.variable,
  sans.variable,
  mono.variable,
  ada.variable,
].join(' ');
