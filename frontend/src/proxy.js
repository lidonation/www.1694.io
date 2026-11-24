import createMiddleware from 'next-intl/middleware';
import { NextResponse } from 'next/server';
import { isLocale, locales } from '@/constants/locales';
import { routing } from '@/i18n/routing';
import { localeRedirectScript } from '@/i18n/redirect';
import english from '../messages/en.json';

const handleLocale = createMiddleware(routing);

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
  if (isLocale(pathname.split('/')[1])) return handleLocale(request);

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
