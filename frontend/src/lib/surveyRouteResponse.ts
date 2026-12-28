import { headerDestinations } from '@/components/layout/header.types';
import { isLocale, locales, type Locale } from '@/constants/locales';
import { getLocaleMessages } from '@/i18n/messages';
import {
  isSurveyMissing,
  surveyReference,
} from '@/services/requests/surveyDetail';
import { minimalStatusPage, renderLoopbackStatus } from './loopbackStatus';

// The survey page streams, so it can no longer answer 404 once it knows. Like
// proposalDetailRoute, this settles the status before the page starts.
export async function surveyRouteResponse(
  url: URL,
  {
    document = true,
    head = false,
  }: { document?: boolean; head?: boolean } = {},
): Promise<Response | null> {
  const parts = url.pathname.split('/').filter(Boolean);
  const localized = isLocale(parts[0]);
  const locale = localized ? parts.shift()! : locales.defaultLocale;
  if (
    !document ||
    parts[0] !== headerDestinations.surveys.slice(1) ||
    parts.length !== 3
  )
    return null;
  // Only a confirmed miss is answered here. A failed or slow read lets the
  // page render: it shows its own placeholder and retryable failed state.
  const reference = surveyReference(parts[1], parts[2]);
  if (reference && !(await isSurveyMissing(reference))) return null;
  const status = 404;
  const headers = {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'private, no-store',
    'X-Robots-Tag': 'noindex, follow',
  };
  if (head) return new Response(null, { status, headers });
  if (localized) {
    const rendered = await renderLoopbackStatus(
      `/${locale}/survey-route-status`,
      {},
      status,
      headers,
    );
    if (rendered) return rendered;
  }
  const messages = await getLocaleMessages(locale as Locale);
  const title = (messages.surveyDetail as Record<string, string>).notFound;
  const list = (messages.surveyList as Record<string, string>).title;
  return minimalStatusPage(
    {
      locale,
      title,
      href: `/${locale}${headerDestinations.surveys}`,
      label: list,
    },
    status,
    headers,
  );
}
