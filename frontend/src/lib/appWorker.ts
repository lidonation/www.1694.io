/** The site's one service worker. Its address stays, so push subscriptions do too. */
export const WORKER = '/push-worker.js';
const CHECK_EVERY_MS = 60 * 60_000;
/** With requests under way, Chrome can take a minute to change workers. */
export const TAKE_OVER_MS = 3000;

/** Remembers, across the reload, that the waiting version was agreed to. */
const AGREED = '1694.update-agreed';
function setAgreed(agreed: boolean) {
  try {
    if (agreed) sessionStorage.setItem(AGREED, '1');
    else sessionStorage.removeItem(AGREED);
  } catch {
    // Storage is blocked: at worst the prompt shows once more.
  }
}
function hasAgreed() {
  try {
    return sessionStorage.getItem(AGREED) !== null;
  } catch {
    return false;
  }
}

/**
 * Registers the worker once the page has loaded and calls `onUpdate` whenever a
 * new version waits to take over. Returns the clean-up.
 */
export function watchAppWorker(
  onUpdate: (registration: ServiceWorkerRegistration) => void,
): () => void {
  const { serviceWorker } = navigator;
  if (process.env.NODE_ENV !== 'production' || !serviceWorker) return () => {};
  const stop = new AbortController();
  const { signal } = stop;

  const start = async () => {
    const registration = await serviceWorker.register(WORKER);
    if (signal.aborted) return;
    const offer = () => {
      // The very first version has nothing to replace.
      if (registration.waiting && registration.active && !hasAgreed())
        onUpdate(registration);
    };
    const follow = () => {
      if (!registration.installing) return;
      // Agreeing to one version says nothing about the next.
      setAgreed(false);
      registration.installing.addEventListener('statechange', offer, {
        signal,
      });
    };
    if (!registration.waiting) setAgreed(false);
    registration.addEventListener('updatefound', follow, { signal });
    follow();
    offer();

    // In-app navigation never makes the browser look for a new version.
    let checked = Date.now();
    const check = () => {
      if (document.hidden || Date.now() - checked < CHECK_EVERY_MS) return;
      checked = Date.now();
      registration.update().catch(() => {});
    };
    document.addEventListener('visibilitychange', check, { signal });
  };
  // Private windows and blocked storage refuse workers; the site works without.
  const begin = () => void start().catch(() => {});
  if (document.readyState === 'complete') begin();
  else window.addEventListener('load', begin, { once: true, signal });
  return () => stop.abort();
}

/**
 * Lets the waiting version take over, then reloads. The page comes from the
 * network either way, so a slow change of workers does not hold the reload back.
 */
export function activateUpdate(
  registration: ServiceWorkerRegistration,
  reload: () => void,
) {
  const { waiting } = registration;
  // Another tab already let it take over.
  if (!waiting) return reload();
  setAgreed(true);
  const { serviceWorker } = navigator;
  // Whichever comes first: a second reload would start the first one over.
  const finish = () => {
    clearTimeout(timer);
    serviceWorker.removeEventListener('controllerchange', finish);
    reload();
  };
  const timer = setTimeout(finish, TAKE_OVER_MS);
  serviceWorker.addEventListener('controllerchange', finish);
  waiting.postMessage({ type: 'activate' });
}
