/** Query parameter the redirect carries so the voter page can say why it opened. */
export const openedHandleParam = 'handle';

// Same shape the backend's GET /handles/resolve/:name accepts.
const handleName = /^(?:[a-z0-9_.-]{1,15}|[a-z0-9_.-]+@[a-z0-9_.-]{1,15})$/i;

/**
 * The lower-cased handle name of a `/voters/<segment>` path segment, without
 * `$`, or null when the segment is not a handle (an address or anything else).
 * Accepts a literal or percent-encoded dollar sign. A segment that starts with
 * `$` but is not a valid name is `''`, so the caller answers 404 without a
 * lookup.
 */
export function voterHandleName(segment: string): string | null {
  let decoded: string;
  try {
    decoded = decodeURIComponent(segment);
  } catch {
    return null;
  }
  if (!decoded.startsWith('$')) return null;
  const name = decoded.slice(1);
  return name.length <= 28 &&
    handleName.test(name) &&
    name !== '.' &&
    name !== '..'
    ? name.toLowerCase()
    : '';
}

/**
 * GET `<base>/handles/resolve/<name>` without credentials or caching. Shared
 * by the proxy redirect and the voter page notice so both ask the same way.
 */
export function fetchHandleResolution(
  base: string,
  name: string,
  init: Pick<RequestInit, 'redirect' | 'signal'> = {},
): Promise<Response> {
  return fetch(
    `${base.replace(/\/$/, '')}/handles/resolve/${encodeURIComponent(name)}`,
    {
      ...init,
      cache: 'no-store',
      credentials: 'omit',
      headers: { Accept: 'application/json' },
    },
  );
}
