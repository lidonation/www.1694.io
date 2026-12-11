import { sitemapEnabled } from '@/lib/sitemap';
import { sitemapOrigin } from '@/lib/sitemapInventory';

export const dynamic = 'force-dynamic';

export function GET(request: Request): Response {
  const origin = sitemapOrigin();
  const enabled = sitemapEnabled(request, origin);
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
