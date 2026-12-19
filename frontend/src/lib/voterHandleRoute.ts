import { urls } from '@/constants/urls';
import { isLocale } from '@/constants/locales';
import { getLocaleMessages } from '@/i18n/messages';
import { normalizeStakeAddress } from '@/components/voters/voterPresentation';
import { adaHandlesEnabled } from './adaHandleSwitch';
import { escapeHtml, renderLoopbackStatus } from './loopbackStatus';

import {
  fetchHandleResolution,
  openedHandleParam,
  voterHandleName,
} from './voterHandle';

export { openedHandleParam, voterHandleName };

export const voterHandleStatusPath = '/voter-handle-status';

type Resolution =
  | { kind: 'found'; stakeAddress: string }
  | { kind: 'missing' }
  | { kind: 'unavailable' };

/**
 * Ask the backend who holds `name` right now. Only a holder that is itself a
 * stake address is followed: an enterprise or payment holder, or a DRep ID,
 * never has a stake address guessed for it. Anything but a clear 404 or a
 * clear holder is `unavailable`, so a provider outage is never a 404.
 */
export async function resolveVoterHandle(name: string): Promise<Resolution> {
  const base = urls.baseServerUrl;
  if (!base) return { kind: 'unavailable' };
  try {
    const result = await fetchHandleResolution(base, name, {
      redirect: 'error',
      signal: AbortSignal.timeout(5000),
    });
    if (result.status === 404 || result.status === 400)
      return { kind: 'missing' };
    if (!result.ok) return { kind: 'unavailable' };
    const body = (await result.json()) as { holder?: unknown };
    if (typeof body?.holder !== 'string') return { kind: 'unavailable' };
    const stakeAddress = normalizeStakeAddress(body.holder);
    return stakeAddress === body.holder
      ? { kind: 'found', stakeAddress }
      : { kind: 'missing' };
  } catch {
    return { kind: 'unavailable' };
  }
}

const noStore = {
  'Cache-Control': 'private, no-store',
  'X-Robots-Tag': 'noindex, follow',
};

/**
 * `/<locale>/voters/$name[/tab]`: a temporary (302) redirect to the holder's
 * stake address route, keeping the locale, tab and query; a 404 page with
 * search recovery when no stake address holds it; a 503 when the lookup
 * cannot answer. Never cached, since handles move. Ordinary stake address
 * routes return null without a lookup.
 */
export async function voterHandleRouteResponse(
  url: URL,
  {
    head = false,
    resolve = resolveVoterHandle,
  }: {
    head?: boolean;
    resolve?: (name: string) => Promise<Resolution>;
  } = {},
): Promise<Response | null> {
  if (!adaHandlesEnabled()) return null;
  const parts = url.pathname.split('/').filter(Boolean);
  if (!isLocale(parts[0]) || parts[1] !== 'voters' || !parts[2]) return null;
  const name = voterHandleName(parts[2]);
  if (name === null) return null;
  const locale = parts[0];
  const result: Resolution = name ? await resolve(name) : { kind: 'missing' };
  if (result.kind === 'found') {
    const destination = new URL(url);
    destination.pathname = [
      '',
      locale,
      'voters',
      result.stakeAddress,
      ...parts.slice(3),
    ].join('/');
    destination.searchParams.set(openedHandleParam, name);
    return new Response(null, {
      status: 302,
      headers: { Location: destination.href, ...noStore },
    });
  }
  const status = result.kind === 'missing' ? 404 : 503;
  const headers = {
    'Content-Type': 'text/html; charset=utf-8',
    ...noStore,
    ...(status === 503 ? { 'Retry-After': '30' } : {}),
  };
  if (head) return new Response(null, { status, headers });
  const rendered = await renderLoopbackStatus(
    `/${locale}${voterHandleStatusPath}`,
    { handle: name, status: String(status) },
    status,
    headers,
  );
  if (rendered) return rendered;
  const messages = await getLocaleMessages(locale);
  const labels = messages.voter as Record<string, string>;
  const title =
    status === 404 ? labels.handleNotHeldTitle : labels.handleLookupFailed;
  return new Response(
    `<!doctype html><html lang="${locale}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex, follow"><title>${escapeHtml(title)} | 1694.io</title></head><body><main><h1>${escapeHtml(title)}</h1><a href="/${locale}/dreps/list">${escapeHtml(labels.searchDReps)}</a></main></body></html>`,
    { status, headers },
  );
}
