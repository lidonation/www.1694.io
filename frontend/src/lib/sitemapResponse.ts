import { publicOrigin } from '@/lib/publicMetadata';
import { isRuntimeSettingEnabled } from '@/lib/runtimeConfig.server';
import { sitemapRequestEligible } from './sitemap';

const notFound = () =>
  new Response(null, {
    status: 404,
    headers: { 'X-Robots-Tag': 'noindex', 'Cache-Control': 'no-store' },
  });

export async function sitemapResponse(
  request: Request,
  build: (origin: string) => Promise<string | null>,
): Promise<Response> {
  // Never use the incoming Host to construct sitemap addresses.
  const origin = publicOrigin();
  if (
    !sitemapRequestEligible(request, origin) ||
    !(await isRuntimeSettingEnabled('sitemap'))
  )
    return notFound();
  try {
    const xml = await build(origin);
    if (xml === null) return notFound();
    return new Response(xml, {
      headers: {
        'Content-Type': 'application/xml; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    });
  } catch {
    return new Response('Sitemap temporarily unavailable', {
      status: 503,
      headers: {
        'Retry-After': '300',
        'Cache-Control': 'no-store',
        'X-Robots-Tag': 'noindex',
      },
    });
  }
}
