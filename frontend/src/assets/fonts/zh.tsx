'use client';
import { Noto_Serif_SC, Noto_Sans_SC } from 'next/font/google';
import { LocaleFontVariables } from './LocaleFontVariables';

const serif = Noto_Serif_SC({
  weight: ['400', '600'],
  style: 'normal',
  display: 'swap',
  adjustFontFallback: false,
  preload: false,
});

const sans = Noto_Sans_SC({
  weight: ['400', '600'],
  style: 'normal',
  display: 'swap',
  adjustFontFallback: false,
  preload: false,
});

export default function Fonts() {
  return (
    <LocaleFontVariables
      serif={['--font-noto-serif-sc', serif.style.fontFamily]}
      sans={['--font-noto-sans-sc', sans.style.fontFamily]}
    />
  );
}
