const htmlEntities: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

/** Escape text for an HTML text node or a double-quoted attribute. */
export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (character) => htmlEntities[character]);
}

/**
 * Render a fixed status page of this same server over loopback and return it
 * with `status`. Next rewrites lose an error status once a loading boundary
 * streams, so proxies use this to keep the shared shell and the real status.
 * Only a local path is fetched and no request identity (cookies, auth) is
 * forwarded. Returns null when PORT is invalid or the render fails, so the
 * caller can fall back to a minimal page with the same status.
 */
export async function renderLoopbackStatus(
  path: string,
  params: Record<string, string>,
  status: number,
  headers: Record<string, string>,
): Promise<Response | null> {
  const port = process.env.PORT || '3000';
  if (!/^[0-9]{1,5}$/.test(port) || Number(port) < 1 || Number(port) > 65535)
    return null;
  const destination = new URL(`http://127.0.0.1:${port}${path}`);
  for (const [key, value] of Object.entries(params))
    destination.searchParams.set(key, value);
  try {
    const rendered = await fetch(destination, {
      cache: 'no-store',
      credentials: 'omit',
      redirect: 'error',
      signal: AbortSignal.timeout(10000),
      headers: { Accept: 'text/html' },
    });
    return rendered.ok
      ? new Response(rendered.body, { status, headers })
      : null;
  } catch {
    return null;
  }
}
