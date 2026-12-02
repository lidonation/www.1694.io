import { headerDestinations } from '@/components/layout/header.types';
import { isLocale, locales, type Locale } from '@/constants/locales';
import { getLocaleMessages } from '@/i18n/messages';
import { getGovernanceAction } from '@/services/requests/governanceActions';
import { canonicalGovernanceActionId } from './governanceActionId';
import { escapeHtml, renderLoopbackStatus } from './loopbackStatus';

export const governanceActionPath = headerDestinations.onChain;
export const governanceActionStatusPath = '/governance-action-status';

async function failure(
  url: URL,
  locale: Locale,
  status: 404 | 503,
  head: boolean,
): Promise<Response> {
  const headers = {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'private, no-store',
    'X-Robots-Tag': 'noindex, follow',
    ...(status === 503 ? { 'Retry-After': '30' } : {}),
  };
  if (head) return new Response(null, { status, headers });
  // Bare paths keep the language chooser policy, so only localized paths
  // render the full shell.
  if (isLocale(url.pathname.split('/')[1])) {
    const rendered = await renderLoopbackStatus(
      `/${locale}${governanceActionStatusPath}`,
      { status: String(status) },
      status,
      headers,
    );
    if (rendered) return rendered;
  }
  const messages = await getLocaleMessages(locale);
  const t = messages.governanceActionRoutes as Record<string, string>;
  const title = t[status === 404 ? 'notFound' : 'unavailable'];
  return new Response(
    `<!doctype html><html lang="${locale}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex, follow"><title>${escapeHtml(title)} | 1694.io</title></head><body><main><h1>${escapeHtml(title)}</h1><a href="/${locale}${governanceActionPath}">${escapeHtml(t.backToList)}</a></main></body></html>`,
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
  let input: string;
  try {
    input = decodeURIComponent(parts[1]);
  } catch {
    return failure(url, locale, 404, head);
  }
  const id = canonicalGovernanceActionId(input);
  if (!id || parts.length > 3 || (parts.length === 3 && parts[2] !== 'votes'))
    return failure(url, locale, 404, head);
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
  if (action.kind !== 'ok')
    return failure(url, locale, action.kind === 'not-found' ? 404 : 503, head);
  return null;
}
