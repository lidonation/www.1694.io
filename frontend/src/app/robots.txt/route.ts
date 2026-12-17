import { sitemapRequestEligible } from '@/lib/sitemap';
import { sitemapOrigin } from '@/lib/sitemapInventory';

import { isRuntimeSettingEnabled } from '@/lib/runtimeConfig.server';

export const dynamic = 'force-dynamic';

export async function GET(request: Request): Promise<Response> {
  const origin = sitemapOrigin();
  const enabled =
    sitemapRequestEligible(request, origin) &&
    (await isRuntimeSettingEnabled('sitemap'));
  // Cloudflare adds its managed content signals/training-bot groups separately.
  // Do not replicate or override those controls at the origin.
  return new Response(
    enabled
      ? `User-agent: *\nAllow: /\n\nSitemap: ${origin}/sitemap.xml\n`
      : 'User-agent: *\nAllow: /\n',
    {
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    },
  );
}
