import { sitemapRequestEligible, sitemapXml } from '@/lib/sitemap';
import { publicSitemapInventory, sitemapOrigin } from '@/lib/sitemapInventory';

import { isRuntimeSettingEnabled } from '@/lib/runtimeConfig.server';

export const dynamic = 'force-dynamic';

export async function GET(request: Request): Promise<Response> {
  const origin = sitemapOrigin();
  if (
    !sitemapRequestEligible(request, origin) ||
    !(await isRuntimeSettingEnabled('sitemap'))
  ) {
    return new Response(null, {
      status: 404,
      headers: { 'X-Robots-Tag': 'noindex', 'Cache-Control': 'no-store' },
    });
  }
  try {
    return new Response(sitemapXml(await publicSitemapInventory(origin)), {
      headers: {
        'Content-Type': 'application/xml; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    });
  } catch {
    return new Response('Public inventory temporarily unavailable', {
      status: 503,
      headers: {
        'Retry-After': '300',
        'Cache-Control': 'no-store',
        'X-Robots-Tag': 'noindex',
      },
    });
  }
}
