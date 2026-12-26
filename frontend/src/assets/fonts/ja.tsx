'use client';
import { Noto_Serif_JP, Noto_Sans_JP } from 'next/font/google';
import { LocaleFontVariables } from './LocaleFontVariables';

const serif = Noto_Serif_JP({
  weight: ['400', '600'],
  style: 'normal',
  display: 'swap',
  adjustFontFallback: false,
  preload: false,
});

const sans = Noto_Sans_JP({
  weight: ['400', '600'],
  style: 'normal',
  display: 'swap',
  adjustFontFallback: false,
  preload: false,
});

export default function Fonts() {
  return (
    <LocaleFontVariables
      serif={['--font-noto-serif-jp', serif.style.fontFamily]}
      sans={['--font-noto-sans-jp', sans.style.fontFamily]}
    />
  );
}
