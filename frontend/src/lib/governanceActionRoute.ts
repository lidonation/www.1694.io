import { headerDestinations } from '@/components/layout/header.types';
import { isLocale, locales, type Locale } from '@/constants/locales';
import { getLocaleMessages } from '@/i18n/messages';
import english from '../../messages/governance-action-states.en.json';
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
  id: string,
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
      { status: String(status), id },
      status,
      headers,
    );
    if (rendered) return rendered;
  }
  const t = english;
  // Translated catalogs already carry the heading and list link (#425 adds
  // the rest); the English-only sentence and retry are marked as English.
  const routes =
    locale === locales.defaultLocale
      ? null
      : ((await getLocaleMessages(locale)).governanceActionRoutes as Record<
          string,
          string
        >);
  const key = status === 404 ? 'notFound' : 'unavailable';
  const title = routes?.[key] ?? t[key];
  const backToList = routes?.backToList ?? t.backToList;
  const en = routes ? ' lang="en"' : '';
  const description =
    t[status === 404 ? 'notFoundDescription' : 'unavailableDescription'];
  const recovery =
    status === 404
      ? `<p translate="no">${escapeHtml(id)}</p><a href="/${locale}${governanceActionPath}">${escapeHtml(backToList)}</a>`
      : `<a${en} href="${escapeHtml(url.pathname + url.search)}">${escapeHtml(t.retry)}</a>`;
  return new Response(
    `<!doctype html><html lang="${routes ? locale : 'en'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex, follow"><title>${escapeHtml(title)} | 1694.io</title></head><body><main><h1>${escapeHtml(title)}</h1><p${en}>${escapeHtml(description)}</p>${recovery}</main></body></html>`,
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
  if (action.kind !== 'ok')
    return failure(
      url,
      locale,
      action.kind === 'not-found' ? 404 : 503,
      head,
      input,
    );
  return null;
}
