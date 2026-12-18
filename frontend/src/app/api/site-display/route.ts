import { isLocale, locales, type Locale } from '@/constants/locales';
import {
  emptySiteDisplay,
  siteDisplaySchema,
  type SiteDisplay,
} from '@/lib/siteDisplay';

export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'no-store' };
const cache = new Map<Locale, { until: number; read: Promise<SiteDisplay> }>();

async function readPublished(origin: string, locale: Locale) {
  try {
    const url = new URL('/site-display', origin);
    url.searchParams.set('locale', locale);
    const response = await fetch(url, {
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(1500),
    });
    if (response.ok) return siteDisplaySchema.parse(await response.json());
  } catch {
    // The CMS is optional to the public shell.
  }
  return emptySiteDisplay;
}

export async function GET(request: Request) {
  const origin = process.env.CMS_SITE_DISPLAY_ORIGIN;
  if (!origin) return Response.json(emptySiteDisplay, { headers });
  const requested = new URL(request.url).searchParams.get('locale');
  const locale = isLocale(requested) ? requested : locales.defaultLocale;
  let entry = cache.get(locale);
  if (!entry || entry.until <= Date.now()) {
    entry = { until: Date.now() + 10_000, read: readPublished(origin, locale) };
    cache.set(locale, entry);
  }
  const { notice, footerLinks } = await entry.read;
  return Response.json(
    {
      notice: notice && Date.parse(notice.endsAt) > Date.now() ? notice : null,
      footerLinks,
    },
    { headers },
  );
}
