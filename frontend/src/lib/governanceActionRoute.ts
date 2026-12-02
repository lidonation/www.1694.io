import { headerDestinations } from '@/components/layout/header.types';
import { isLocale, locales, type Locale } from '@/constants/locales';
import { getLocaleMessages } from '@/i18n/messages';
import { getGovernanceAction } from '@/services/requests/governanceActions';
import { canonicalGovernanceActionId } from './governanceActionId';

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
  const port = process.env.PORT || '3000';
  if (
    isLocale(url.pathname.split('/')[1]) &&
    /^[0-9]{1,5}$/.test(port) &&
    Number(port) > 0 &&
    Number(port) <= 65535
  ) {
    const destination = new URL(
      `http://127.0.0.1:${port}/${locale}${governanceActionStatusPath}`,
    );
    destination.searchParams.set('status', String(status));
    try {
      const rendered = await fetch(destination, {
        cache: 'no-store',
        credentials: 'omit',
        redirect: 'error',
        signal: AbortSignal.timeout(10000),
        headers: { Accept: 'text/html' },
      });
      if (rendered.ok) return new Response(rendered.body, { status, headers });
    } catch {
      /* The fallback still preserves the error status if rendering fails. */
    }
  }
  const messages = await getLocaleMessages(locale);
  const t = messages.governanceActionRoutes as Record<string, string>;
  const escape = (text: string) =>
    text.replace(
      /[&<>"']/g,
      (c) =>
        ({
          '&': '&amp;',
          '<': '&lt;',
          '>': '&gt;',
          '"': '&quot;',
          "'": '&#39;',
        })[c]!,
    );
  const title = t[status === 404 ? 'notFound' : 'unavailable'];
  return new Response(
    `<!doctype html><html lang="${locale}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex, follow"><title>${escape(title)} | 1694.io</title></head><body><main><h1>${escape(title)}</h1><a href="/${locale}${governanceActionPath}">${escape(t.backToList)}</a></main></body></html>`,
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
