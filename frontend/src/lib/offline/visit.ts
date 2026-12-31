const AFTER_MS = 1500;

/** The build files this tab has loaded, including those loaded on demand. */
export const loadedFiles = () =>
  performance
    .getEntriesByType('resource')
    .map(({ name }) => name)
    .filter((name) => name.startsWith(`${location.origin}/_next/static/`));

/**
 * Asks the worker to save a page that was opened (#897). It waits until the page
 * is quiet, so saving never competes with loading. The worker decides whether
 * the address is on the list.
 */
export function savePage(url: string) {
  // Undefined where workers are refused, such as private windows.
  const { serviceWorker } = navigator;
  if (process.env.NODE_ENV !== 'production' || !serviceWorker) return;
  setTimeout(async () => {
    const { active } = await serviceWorker.ready;
    active?.postMessage({ type: 'visited', url, files: loadedFiles() });
  }, AFTER_MS);
}

/** Deletes expired copies, and what an interrupted wipe left behind. */
export function tidySavedPages() {
  const { serviceWorker } = navigator;
  if (process.env.NODE_ENV !== 'production' || !serviceWorker) return;
  void serviceWorker.ready.then(({ active }) =>
    active?.postMessage({ type: 'tidy' }),
  );
}
