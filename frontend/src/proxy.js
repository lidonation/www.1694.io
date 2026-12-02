import createMiddleware from 'next-intl/middleware';
import { NextResponse } from 'next/server';
import { isLocale, locales } from '@/constants/locales';
import { routing } from '@/i18n/routing';
import { localeRedirectScript } from '@/i18n/redirect';
import { isBarePagePath } from '@/i18n/bareRoutes';
import english from '../messages/en.json';
import { profileRouteResponse } from '@/lib/profileRoute';
import { drepSiblingRoutes } from '@/lib/profileTabs';
import {
  publicRouteMetadata,
  publicRouteLanguages,
} from '@/lib/publicMetadata';
import { directoryCanonical, parseDirectoryState } from '@/lib/directory';
import { headerDestinations } from '@/components/layout/header.types';

import { governanceActionRouteResponse } from '@/lib/governanceActionRoute';

const handleLocale = createMiddleware(routing);
const legacyProposalPath = new RegExp(
  `^/(?:(${locales.variants.join('|')})/)?proposals(?:/[^/]+)?$`,
);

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

function qualifyAlternates(response, request, parts) {
  // next-intl knows locale syntax, not whether a translated public page exists.
  response.headers.delete('link');
  if (parts[1] === 'cardano-governance-actions')
    response.headers.set('X-Robots-Tag', 'noindex, follow');
  const path = parts.length === 1 ? '/' : `/${parts.slice(1).join('/')}`;
  if (response.status !== 200 || !publicRouteLanguages(path).length)
    return response;
  let variant;
  if (path === '/dreps/list') {
    const params = {};
    for (const [key, value] of request.nextUrl.searchParams) {
      if (!(key in params)) params[key] = value;
    }
    variant = directoryCanonical(parseDirectoryState(params));
  }
  const metadata = publicRouteMetadata(parts[0], path, variant);
  const languages = metadata.alternates?.languages;
  if (languages) {
    response.headers.set(
      'link',
      Object.entries(languages)
        .map(
          ([language, url]) =>
            `<${url}>; rel="alternate"; hreflang="${language}"`,
        )
        .join(', '),
    );
  }
  return response;
}

export default async function proxy(request) {
  const { pathname, search } = request.nextUrl;
  const actionResponse = await governanceActionRouteResponse(
    new URL(request.url),
    {
      lookup: isDocumentRequest(request),
      head: request.method === 'HEAD',
    },
  );
  if (actionResponse) return actionResponse;
  if (legacyProposalPath.test(pathname)) {
    const destination = new URL(request.url);
    destination.pathname = pathname.replace(
      '/proposals',
      headerDestinations.offChain,
    );
    return NextResponse.redirect(destination, 308);
  }
  if (
    /^\/(api|_next|static)(\/|$)/.test(pathname) ||
    /\.(svg|png|jpe?g|avif|webp|gif|ico|css|js|map|woff2?|ttf|otf|pdf|txt|xml|json|webmanifest)$/i.test(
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
      return qualifyAlternates(
        await profileResponse(request, parts),
        request,
        parts,
      );
    }
    return qualifyAlternates(handleLocale(request), request, parts);
  }

  const headers = {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'private, no-store',
    'X-Robots-Tag': 'noindex, follow',
  };
  if (!isBarePagePath(pathname)) {
    return new NextResponse(
      request.method === 'HEAD'
        ? null
        : `<!doctype html><html lang="${locales.defaultLocale}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex, follow"><title>${english.system.notFound} · 1694.io</title></head><body><main><h1>${english.system.notFound}</h1><a href="/${locales.defaultLocale}/">${english.system.goHome}</a></main></body></html>`,
      { status: 404, headers },
    );
  }
  // Guard the English destination the chooser links to with the same
  // public-profile checks, so both addresses share one status.
  const localized = new URL(request.url);
  localized.pathname = `/${locales.defaultLocale}${pathname}`;
  const profile = await profileRouteResponse(localized, {
    lookup: isDocumentRequest(request),
  });
  if (profile && [404, 503].includes(profile.status)) {
    const errorHeaders = new Headers(profile.headers);
    errorHeaders.set('X-Robots-Tag', 'noindex, follow');
    return new Response(request.method === 'HEAD' ? null : profile.body, {
      status: profile.status,
      headers: errorHeaders,
    });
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
    request.method === 'HEAD'
      ? null
      : `<!doctype html><html lang="${locales.defaultLocale}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex, follow"><title>1694.io</title><script>${localeRedirectScript}</script></head><body><main><a href="${fallback}">${english.common.continueInEnglish}</a></main></body></html>`,
    {
      headers,
    },
  );
}

export const config = {
  matcher: ['/((?!_next(?:/|$)|api(?:/|$)|static(?:/|$)).*)'],
};
