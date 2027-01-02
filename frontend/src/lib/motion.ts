/** The device asks for less motion, or the reader chose it in Preferences. */
export function prefersReducedMotion() {
  return (
    document.documentElement.dataset.motion === 'reduce' ||
    Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
  );
}

/** A computed length as a number; `auto` and an empty value count as 0. */
export const pixels = (value: string) => Number.parseFloat(value) || 0;

/** The site's `--motion-grow-*` tokens (globals.css) as animation timing. */
export function growTiming(style: CSSStyleDeclaration) {
  const raw = style.getPropertyValue('--motion-grow-duration').trim();
  const value = Number.parseFloat(raw);
  // The production build rewrites `520ms` as `.52s`.
  const unit = /\ds$/.test(raw) ? 1000 : 1;
  return {
    duration: Number.isFinite(value) ? value * unit : 520,
    easing: style.getPropertyValue('--motion-grow-ease').trim() || 'ease-out',
  };
}
