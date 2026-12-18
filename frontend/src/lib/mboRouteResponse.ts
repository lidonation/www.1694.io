import { isLocale, locales, type Locale } from '@/constants/locales';
import { getLocaleMessages } from '@/i18n/messages';
import { getMboGroups } from '@/services/requests/getMboGroups';
import { isMboSlug, mboDirectoryPath } from './mboRoutes';
import { escapeHtml, renderLoopbackStatus } from './loopbackStatus';

// A streaming notFound() can answer 200. Preserve the HTTP status with the
// same loopback-shell strategy used for entity and governance-action routes.
export async function mboRouteResponse(
  url: URL,
  {
    document = true,
    head = false,
    lookup = getMboGroups,
  }: { document?: boolean; head?: boolean; lookup?: typeof getMboGroups } = {},
): Promise<Response | null> {
  const parts = url.pathname.split('/').filter(Boolean);
  const localized = isLocale(parts[0]);
  const locale = localized ? parts.shift()! : locales.defaultLocale;
  if (
    !document ||
    parts[0] !== mboDirectoryPath.slice(1) ||
    parts.length < 2 ||
    /\.[a-z0-9]+$/i.test(parts.at(-1)!)
  )
    return null;
  const groups =
    parts.length === 2 && isMboSlug(parts[1]) ? await lookup() : [];
  // Only a confirmed miss is answered here. When the group list cannot be
  // read, the page renders and shows its own failed state instead of a 503.
  if (!groups || groups.some((group) => group.slug === parts[1])) return null;
  const status = 404;
  const headers = {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'private, no-store',
    'X-Robots-Tag': 'noindex, follow',
  };
  if (head) return new Response(null, { status, headers });
  if (localized) {
    const rendered = await renderLoopbackStatus(
      `/${locale}/mbo-route-status`,
      {
        path: url.pathname,
        status: String(status),
      },
      status,
      headers,
    );
    if (rendered) return rendered;
  }
  const messages = await getLocaleMessages(locale as Locale);
  const system = messages.system as Record<string, string>;
  const labels = messages.mboRoutes as Record<string, string>;
  const title = system.notFound;
  return new Response(
    `<!doctype html><html lang="${locale}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex, follow"><title>${escapeHtml(title)} · 1694.io</title></head><body><main><h1>${escapeHtml(title)}</h1><a href="/${locale}${mboDirectoryPath}">${escapeHtml(labels.allGroups)}</a></main></body></html>`,
    { status, headers },
  );
}
