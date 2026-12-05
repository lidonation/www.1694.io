import { entityDirectoryPath } from './entityRoutes';
import { isLocale, locales, type Locale } from '@/constants/locales';
import { getLocaleMessages } from '@/i18n/messages';
import { escapeHtml, renderLoopbackStatus } from './loopbackStatus';

// Remove this unpublished-family guard as the entity page tickets ship. Like
// proposalDetailRoute, it keeps not-found HTTP status outside streaming layouts.
export async function entityRouteResponse(
  url: URL,
  { document = true, head = false } = {},
): Promise<Response | null> {
  const parts = url.pathname.split('/').filter(Boolean);
  const localized = isLocale(parts[0]);
  const locale = localized ? parts.shift()! : locales.defaultLocale;
  if (
    parts[0] !== entityDirectoryPath.slice(1) ||
    parts.length === 1 ||
    !document
  )
    return null;
  const headers = {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'private, no-store',
    'X-Robots-Tag': 'noindex, follow',
  };
  if (head) return new Response(null, { status: 404, headers });
  if (localized) {
    const rendered = await renderLoopbackStatus(
      `/${locale}/entity-route-status`,
      { path: url.pathname },
      404,
      headers,
    );
    if (rendered) return rendered;
  }
  const messages = await getLocaleMessages(locale as Locale);
  const labels = messages.system as Record<string, string>;
  const title = labels.notFound;
  return new Response(
    `<!doctype html><html lang="${locale}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex, follow"><title>${escapeHtml(title)} | 1694.io</title></head><body><main><h1>${escapeHtml(title)}</h1><a href="/${locale}">${escapeHtml(labels.goHome)}</a></main></body></html>`,
    { status: 404, headers },
  );
}
