/**
 * Runs work the first view does not need once the browser is idle, such as
 * fetching code for a dialog. Safari has no `requestIdleCallback`.
 */
export function whenIdle(work: () => void) {
  if (typeof window.requestIdleCallback === 'function') {
    const id = window.requestIdleCallback(work);
    return () => window.cancelIdleCallback(id);
  }
  const id = window.setTimeout(work, 2000);
  return () => window.clearTimeout(id);
}
