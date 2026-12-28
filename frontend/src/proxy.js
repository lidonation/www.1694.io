import { mboRouteResponse } from '@/lib/mboRouteResponse';
import { surveyRouteResponse } from '@/lib/surveyRouteResponse';
import { entityDirectoryPath, legacyEntityPath } from '@/lib/entityRoutes';
import { entityRouteResponse } from '@/lib/entityRouteResponse';
import { webMcpTrialToken } from '@/lib/agentTools.server';
import createMiddleware from 'next-intl/middleware';
import { NextResponse } from 'next/server';
import { isLocale, locales } from '@/constants/locales';
import { routing } from '@/i18n/routing';
import { localeRedirectScript } from '@/i18n/redirect';
import { bareCanonicalPath, isBarePagePath } from '@/i18n/bareRoutes';
import english from '../messages/en.json';
import { proposalDetailRouteResponse } from '@/lib/proposalDetailRoute';
import { profileRouteResponse } from '@/lib/profileRoute';
import { drepSiblingRoutes } from '@/lib/profileTabs';
import {
  publicCanonical,
  publicRouteMetadata,
  publicRouteLanguages,
} from '@/lib/publicMetadata';
import { actionListCanonical } from '@/lib/onChainActionList';
import { parseActionListParams } from '@/lib/governanceActionParams';
import { directoryRouteCanonical } from '@/lib/directory';
import { headerDestinations } from '@/components/layout/header.types';
import {
  governanceActionPath,
  governanceActionRouteResponse,
} from '@/lib/governanceActionRoute';
import { escapeHtml, renderLoopbackStatus } from '@/lib/loopbackStatus';
import { voterHandleRouteResponse } from '@/lib/voterHandleRoute';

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
  // Next rewrites lose the error status when a loading boundary streams.
  const rendered = await renderLoopbackStatus(
    `/${parts[0]}/profile-status`,
    { id: parts[2], status: String(response.status) },
    response.status,
    {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'private, no-store',
      'X-Robots-Tag': 'noindex',
      ...(response.status === 503 ? { 'Retry-After': '30' } : {}),
    },
  );
  return rendered || response;
}

function indexableActionList(searchParams) {
  const { state, dropped } = parseActionListParams(searchParams);
  return dropped.length === 0 && actionListCanonical(state).indexable;
}

function qualifyAlternates(response, request, parts) {
  // next-intl knows locale syntax, not whether a translated public page exists.
  response.headers.delete('link');
  if (
    `/${parts[1]}` === governanceActionPath &&
    (parts[0] !== 'en' ||
      parts.length > 3 ||
      (parts.length === 2 &&
        !indexableActionList(request.nextUrl.searchParams)))
  )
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
    variant = directoryRouteCanonical(params);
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

const legacyEntities = new RegExp(
  `^/(?:(${locales.variants.join('|')})/)?${legacyEntityPath.slice(1)}(?=/|$)`,
);

const isFile = (pathname) =>
  /^\/(api|_next|static)(\/|$)/.test(pathname) ||
  /\.(svg|png|jpe?g|avif|webp|gif|ico|css|js|map|woff2?|ttf|otf|pdf|txt|xml|json|webmanifest)$/i.test(
    pathname,
  );

/**
 * Every page carries the WebMCP trial token from here, because a static page
 * cannot follow the live setting. Chrome reads it only from a document, so an
 * in-app navigation or link prefetch does not wait for the setting.
 */
export default async function proxy(request) {
  if (isFile(request.nextUrl.pathname) || request.headers.get('rsc'))
    return routeResponse(request);
  const [response, token] = await Promise.all([
    routeResponse(request),
    webMcpTrialToken(),
  ]);
  // A redirect shows no page, and its headers may be immutable.
  if (token && !response.headers.has('location'))
    response.headers.set('Origin-Trial', token);
  return response;
}

async function routeResponse(request) {
  const { pathname, search } = request.nextUrl;
  if (legacyEntities.test(pathname)) {
    const destination = new URL(request.url);
    destination.pathname = pathname.replace(
      legacyEntityPath,
      entityDirectoryPath,
    );
    return NextResponse.redirect(destination, 308);
  }
  const mboResponse = await mboRouteResponse(new URL(request.url), {
    document: isDocumentRequest(request),
    head: request.method === 'HEAD',
  });
  if (mboResponse) return mboResponse;
  const surveyResponse = await surveyRouteResponse(new URL(request.url), {
    document: isDocumentRequest(request),
    head: request.method === 'HEAD',
  });
  if (surveyResponse) return surveyResponse;
  const entityResponse = await entityRouteResponse(new URL(request.url), {
    document: isDocumentRequest(request),
    head: request.method === 'HEAD',
  });
  if (entityResponse) return entityResponse;
  const actionResponse = await governanceActionRouteResponse(
    new URL(request.url),
    {
      lookup: isDocumentRequest(request),
      head: request.method === 'HEAD',
    },
  );
  if (actionResponse) return actionResponse;
  const proposalResponse = await proposalDetailRouteResponse(
    new URL(request.url),
    { lookup: isDocumentRequest(request), head: request.method === 'HEAD' },
  );
  if (proposalResponse) return proposalResponse;
  // `/voters/$name` resolves on every request, prefetch included: a handle
  // can change hands, so the answer is never cached.
  const voterHandleResponse = await voterHandleRouteResponse(
    new URL(request.url),
    { head: request.method === 'HEAD' },
  );
  if (voterHandleResponse) return voterHandleResponse;
  if (legacyProposalPath.test(pathname)) {
    const destination = new URL(request.url);
    destination.pathname = pathname.replace(
      '/proposals',
      headerDestinations.offChain,
    );
    return NextResponse.redirect(destination, 308);
  }
  if (isFile(pathname)) return NextResponse.next();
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

  const fallback = escapeHtml(`/${locales.defaultLocale}${pathname}${search}`);
  // Search engines treat this document as the English page, which keeps links to
  // bare addresses counting. Pages that are not public stay noindex.
  const canonical = bareCanonicalPath(pathname, search);
  if (canonical) delete headers['X-Robots-Tag'];
  const indexing = canonical
    ? `<link rel="canonical" href="${escapeHtml(publicCanonical(locales.defaultLocale, canonical))}">`
    : '<meta name="robots" content="noindex, follow">';
  // Only the browser can choose a stored language without sending it in a cookie.
  return new NextResponse(
    request.method === 'HEAD'
      ? null
      : `<!doctype html><html lang="${locales.defaultLocale}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">${indexing}<title>1694.io</title><script>${localeRedirectScript}</script></head><body><main><a href="${fallback}">${english.common.continueInEnglish}</a></main></body></html>`,
    {
      headers,
    },
  );
}

export const config = {
  matcher: ['/((?!_next(?:/|$)|api(?:/|$)|static(?:/|$)).*)'],
};
