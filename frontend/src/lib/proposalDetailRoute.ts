import { headerDestinations } from '@/components/layout/header.types';
import { isLocale, locales } from '@/constants/locales';
import { getProposalDetail } from '@/services/requests/getProposalDetail';
import { getLocaleMessages } from '@/i18n/messages';
import type { Locale } from '@/constants/locales';
import { escapeHtml, renderLoopbackStatus } from './loopbackStatus';

export async function proposalDetailRouteResponse(
  url: URL,
  { lookup = true, head = false }: { lookup?: boolean; head?: boolean } = {},
): Promise<Response | null> {
  const parts = url.pathname.split('/').filter(Boolean);
  const localized = isLocale(parts[0]);
  const locale = localized ? parts.shift()! : locales.defaultLocale;
  if (
    parts[0] !== headerDestinations.offChain.slice(1) ||
    parts.length !== 2 ||
    !lookup
  )
    return null;
  let id: string;
  try {
    id = decodeURIComponent(parts[1]);
  } catch {
    id = '';
  }
  const result = id
    ? await getProposalDetail(id)
    : { status: 'not-found' as const };
  // Only a confirmed miss is answered here. A timeout or backend failure lets
  // the page render: it shows its own retryable failed state.
  if (result.status !== 'not-found') return null;
  const status = 404;
  const headers = {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'private, no-store',
    'X-Robots-Tag': 'noindex, follow',
  };
  if (head) return new Response(null, { status, headers });
  if (localized) {
    const rendered = await renderLoopbackStatus(
      `/${locale}/proposal-detail-status`,
      { id, status: String(status) },
      status,
      headers,
    );
    if (rendered) return rendered;
  }
  const messages = await getLocaleMessages(locale as Locale);
  const labels = messages.proposalDetail as Record<string, string>;
  const title = labels.notFound;
  return new Response(
    `<!doctype html><html lang="${locale}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex, follow"><title>${escapeHtml(title)} | 1694.io</title></head><body><main><h1>${escapeHtml(title)}</h1><a href="/${locale}${headerDestinations.offChain}">${escapeHtml(labels.back)}</a></main></body></html>`,
    { status, headers },
  );
}
