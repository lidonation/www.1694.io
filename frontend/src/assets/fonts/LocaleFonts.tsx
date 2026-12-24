'use client';
import dynamic from 'next/dynamic';

// Each Japanese or Chinese face brings hundreds of @font-face rules. Loading
// them from a client component keeps that CSS in its own file; imported by the
// layout, it would block the first render of every language.
//
// This renders above every error boundary in the layout, so a font script that
// fails to load must leave the fallback fonts, not replace the page.
const withoutFonts = () => ({ default: () => null });
const fonts = {
  ja: dynamic(() => import('./ja').catch(withoutFonts)),
  zh: dynamic(() => import('./zh').catch(withoutFonts)),
};

export function LocaleFonts({ locale }: { locale: string }) {
  if (locale !== 'ja' && locale !== 'zh') return null;
  const Fonts = fonts[locale];
  return <Fonts />;
}
