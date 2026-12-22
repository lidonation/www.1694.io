/** The device asks for less motion, or the reader chose it in Preferences. */
export function prefersReducedMotion() {
  return (
    document.documentElement.dataset.motion === 'reduce' ||
    Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
  );
}
