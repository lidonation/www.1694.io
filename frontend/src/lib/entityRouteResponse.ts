import { entityClaimsEnabled } from './entityClaimFeature';
import { disputeSubject } from './entityDispute';
import {
  entityDirectoryPath,
  entityPath,
  isEntityProfileTab,
  isEntitySlug,
} from './entityRoutes';
import { isLocale, locales, type Locale } from '@/constants/locales';
import { getLocaleMessages } from '@/i18n/messages';
import { getEntityProfile } from '@/services/requests/getEntityProfile';
import type { EntityProfileResult } from './entityProfile';
import { escapeHtml, renderLoopbackStatus } from './loopbackStatus';

export const entityStatusPath = '/entity-route-status';

// The profile is answered from its lookup: found renders, a retired alias
// moves and unknown is a real 404. A failed or timed-out read also renders:
// the page shows its own retryable failed state instead of a hard 503. The
// claim form stays a 404 while public claim entry is disabled.
// Like proposalDetailRoute, this keeps the status outside streaming layouts.
export async function entityRouteResponse(
  url: URL,
  {
    document = true,
    head = false,
    lookup = getEntityProfile,
  }: {
    document?: boolean;
    head?: boolean;
    lookup?: (slug: string) => Promise<EntityProfileResult>;
  } = {},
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
  const child = parts.length === 3 ? parts[2] : undefined;
  const tab =
    child !== 'profile' &&
    (child === 'dispute' ||
      (child === 'claim' && (await entityClaimsEnabled())) ||
      isEntityProfileTab(child))
      ? child
      : 'profile';
  const profile =
    (parts.length === 2 || tab !== 'profile') && isEntitySlug(parts[1]);
  if (profile && !localized) return null;
  const status = 404;
  const params: Record<string, string> = { path: url.pathname };
  if (profile) {
    const result = await lookup(parts[1]);
    if (result.status === 'found' || result.status === 'failed') return null;
    if (result.status === 'moved') {
      const destination = new URL(url);
      destination.pathname = `/${locale}${entityPath(result.slug, tab)}`;
      return Response.redirect(destination, 308);
    }
    Object.assign(params, {
      entity: parts[1],
      status: String(status),
      ...(tab !== 'profile' ? { tab } : {}),
    });
    if (tab === 'dispute') {
      const subjects = url.searchParams.getAll('subject');
      const subject =
        subjects.length === 1 ? disputeSubject(subjects[0]) : undefined;
      if (subject) params.subject = subject;
    }
  }
  if (head) return new Response(null, { status, headers });
  if (localized) {
    const rendered = await renderLoopbackStatus(
      `/${locale}${entityStatusPath}`,
      params,
      status,
      headers,
    );
    if (rendered) return rendered;
  }
  const messages = await getLocaleMessages(locale as Locale);
  const labels = messages.system as Record<string, string>;
  const title = labels.notFound;
  return new Response(
    `<!doctype html><html lang="${locale}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex, follow"><title>${escapeHtml(title)} | 1694.io</title></head><body><main><h1>${escapeHtml(title)}</h1><a href="/${locale}">${escapeHtml(labels.goHome)}</a></main></body></html>`,
    { status, headers },
  );
}
