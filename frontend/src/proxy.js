import createMiddleware from 'next-intl/middleware';
import { NextResponse } from 'next/server';
import { isLocale, locales } from '@/constants/locales';
import { routing } from '@/i18n/routing';
import { localeRedirectScript } from '@/i18n/redirect';
import { isVotingOptionView } from '@/lib/drepDisplay';
import { profileRouteFromPath, profileTabPath } from '@/lib/profileTabs';
import { getPublicDRep } from '@/services/requests/getPublicDRep';
import english from '../messages/en.json';

const handleLocale = createMiddleware(routing);

// A layout under loading.tsx streams, and a streamed response is always 200.
// A direct request for an unknown DRep is therefore served by a route with no
// loading boundary above it, which can answer 404 with the same page. In-app
// navigation carries the `rsc` header and skips the lookup, as does anything
// the API could not answer.
async function profileResponse(request, route) {
  const response = handleLocale(request);
  if (!['GET', 'HEAD'].includes(request.method) || request.headers.has('rsc'))
    return response;
  // The layout asks again with its own limit, so this wait stays short.
  const result = await getPublicDRep(route.id, 2000);
  if (result.status !== 'not-found') return response;
  const unknown = request.nextUrl.clone();
  unknown.pathname = `/unknown-drep/${route.locale}/${encodeURIComponent(route.id)}`;
  return NextResponse.rewrite(unknown, {
    // The page is generated statically; the answer must not be cached, since
    // the ID may be registered later.
    headers: {
      'X-Robots-Tag': 'noindex',
      'Cache-Control': 'private, no-store',
    },
  });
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
    const route = profileRouteFromPath(pathname);
    if (!route) return handleLocale(request);
    if (
      isVotingOptionView(route.id) &&
      (route.tab === 'votes' || route.tab === 'notes')
    ) {
      return NextResponse.redirect(
        new URL(`/${route.locale}${profileTabPath(route.id)}`, request.url),
      );
    }
    if (isVotingOptionView(route.id)) return handleLocale(request);
    return profileResponse(request, route);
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
