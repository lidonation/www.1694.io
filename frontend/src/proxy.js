import createMiddleware from 'next-intl/middleware';
import { NextResponse } from 'next/server';
import { isLocale, locales } from '@/constants/locales';
import { routing } from '@/i18n/routing';
import { localeRedirectScript } from '@/i18n/redirect';
import english from '../messages/en.json';
import { profileRouteResponse } from '@/lib/profileRoute';
import { drepSiblingRoutes } from '@/lib/profileTabs';

const handleLocale = createMiddleware(routing);

// Client navigations and prefetches never show an HTTP status to a reader,
// so they skip the upstream existence read instead of fanning out one per link.
function isDocumentRequest(request) {
  const headers = request.headers;
  return !(
    headers.get('rsc') ||
    headers.get('next-router-prefetch') ||
    headers.get('purpose') === 'prefetch' ||
    headers.get('sec-purpose')?.includes('prefetch')
  );
}

async function profileResponse(request, parts) {
  const response = await profileRouteResponse(new URL(request.url), {
    lookup: isDocumentRequest(request),
  });
  if (!response || ![404, 503].includes(response.status))
    return response || handleLocale(request);
  const port = process.env.PORT || '3000';
  if (!/^[0-9]{1,5}$/.test(port) || Number(port) < 1 || Number(port) > 65535)
    return response;
  // Next rewrites lose the error status when a loading boundary streams.
  // Render the shared error surface over loopback, without forwarding identity.
  const destination = new URL(
    `http://127.0.0.1:${port}/${parts[0]}/profile-status`,
  );
  destination.searchParams.set('id', parts[2]);
  destination.searchParams.set('status', String(response.status));
  try {
    const rendered = await fetch(destination, {
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(10000),
      headers: { Accept: 'text/html' },
    });
    if (!rendered.ok) return response;
    return new Response(rendered.body, {
      status: response.status,
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'private, no-store',
        'X-Robots-Tag': 'noindex',
        ...(response.status === 503 ? { 'Retry-After': '30' } : {}),
      },
    });
  } catch {
    return response;
  }
}

export default function proxy(request) {
  const { pathname, search } = request.nextUrl;
  if (
    /^\/(api|_next|static)(\/|$)/.test(pathname) ||
    /\.(svg|png|jpe?g|webp|gif|ico|css|js|map|woff2?|ttf|otf|pdf|txt|xml|json|webmanifest)$/i.test(
      pathname,
    )
  ) {
    return NextResponse.next();
  }
  if (isLocale(pathname.split('/')[1])) {
    const parts = pathname.split('/').filter(Boolean);
    if (
      parts[1] === 'dreps' &&
      parts[2] &&
      !drepSiblingRoutes.includes(parts[2])
    ) {
      return profileResponse(request, parts);
    }
    return handleLocale(request);
  }

  const fallback = `/${locales.defaultLocale}${pathname}${search}`.replace(
    /[&"<>']/g,
    (character) =>
      ({ '&': '&amp;', '"': '&quot;', '<': '&lt;', '>': '&gt;', "'": '&#39;' })[
        character
      ],
  );
  // Only the browser can choose a stored language without sending it in a cookie.
  return new NextResponse(
    `<!doctype html><html lang="${locales.defaultLocale}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>1694.io</title><script>${localeRedirectScript}</script></head><body><a href="${fallback}">${english.common.continueInEnglish}</a></body></html>`,
    {
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'private, no-store',
      },
    },
  );
}

export const config = {
  matcher: ['/((?!_next(?:/|$)|api(?:/|$)|static(?:/|$)).*)'],
};
