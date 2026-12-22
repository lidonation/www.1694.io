import { sitemapIndex } from '@/lib/sitemap';
import { sitemapResponse } from '@/lib/sitemapResponse';

export const dynamic = 'force-dynamic';

export const GET = (request: Request) => sitemapResponse(request, sitemapIndex);
