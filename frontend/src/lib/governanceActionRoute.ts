import { headerDestinations } from '@/components/layout/header.types';
import { isLocale, locales, type Locale } from '@/constants/locales';
import { getLocaleMessages } from '@/i18n/messages';
import type english from '../../messages/en.json';
import { getGovernanceAction } from '@/services/requests/governanceActions';
import { canonicalGovernanceActionId } from './governanceActionId';
import { escapeHtml, renderLoopbackStatus } from './loopbackStatus';

export const governanceActionPath = headerDestinations.onChain;
export const governanceActionStatusPath = '/governance-action-status';

async function failure(
  url: URL,
  locale: Locale,
  status: 404,
  head: boolean,
  id: string,
): Promise<Response> {
  const headers = {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'private, no-store',
    'X-Robots-Tag': 'noindex, follow',
  };
  if (head) return new Response(null, { status, headers });
  // Bare paths keep the language chooser policy, so only localized paths
  // render the full shell.
  if (isLocale(url.pathname.split('/')[1])) {
    const rendered = await renderLoopbackStatus(
      `/${locale}${governanceActionStatusPath}`,
      { status: String(status), id },
      status,
      headers,
    );
    if (rendered) return rendered;
  }
  const messages = await getLocaleMessages(locale);
  const t =
    messages.governanceActionStates as typeof english.governanceActionStates;
  const title = t.notFound;
  const description = t.notFoundDescription;
  const recovery = `<p translate="no">${escapeHtml(id)}</p><a href="/${locale}${governanceActionPath}">${escapeHtml(t.backToList)}</a>`;
  return new Response(
    `<!doctype html><html lang="${locale}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex, follow"><title>${escapeHtml(title)} | 1694.io</title></head><body><main><h1>${escapeHtml(title)}</h1><p>${escapeHtml(description)}</p>${recovery}</main></body></html>`,
    { status, headers },
  );
}

export async function governanceActionRouteResponse(
  url: URL,
  { lookup = true, head = false }: { lookup?: boolean; head?: boolean } = {},
): Promise<Response | null> {
  const parts = url.pathname.split('/').filter(Boolean);
  const locale = isLocale(parts[0])
    ? (parts.shift() as Locale)
    : locales.defaultLocale;
  if (parts[0] !== governanceActionPath.slice(1)) return null;
  if (parts.length === 1) return null;
  let input = parts[1];
  try {
    input = decodeURIComponent(parts[1]);
  } catch {
    return failure(url, locale, 404, head, input);
  }
  const id = canonicalGovernanceActionId(input);
  if (!id || parts.length > 3 || (parts.length === 3 && parts[2] !== 'votes'))
    return failure(url, locale, 404, head, input);
  if (parts[1] !== id) {
    const destination = new URL(url);
    destination.pathname = `${isLocale(url.pathname.split('/')[1]) ? `/${locale}` : ''}${governanceActionPath}/${id}${parts[2] ? '/votes' : ''}`;
    return new Response(null, {
      status: 308,
      headers: {
        Location: destination.href,
        'X-Robots-Tag': 'noindex, follow',
      },
    });
  }
  if (!lookup) return null;
  const action = await getGovernanceAction(id);
  // Only a confirmed miss is answered here. A timeout or backend failure lets
  // the page render, which reads the action again and degrades on its own.
  if (action.kind === 'not-found')
    return failure(url, locale, 404, head, input);
  return null;
}
