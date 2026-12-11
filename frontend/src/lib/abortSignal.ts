/**
 * A signal that aborts after `ms` or when `signal` aborts, whichever is first.
 * AbortSignal.any is missing before Safari 17.4, which Next's default browser
 * targets still include, so the combination falls back to a linked controller.
 */
export function withTimeout(ms: number, signal?: AbortSignal): AbortSignal {
  const timeout = AbortSignal.timeout(ms);
  if (!signal) return timeout;
  if (typeof AbortSignal.any === 'function')
    return AbortSignal.any([signal, timeout]);
  const controller = new AbortController();
  for (const source of [signal, timeout]) {
    if (source.aborted) {
      controller.abort(source.reason);
      break;
    }
    source.addEventListener('abort', () => controller.abort(source.reason), {
      once: true,
    });
  }
  return controller.signal;
}
