import { sitemapFile } from '@/lib/sitemap';
import { sitemapResponse } from '@/lib/sitemapResponse';

export const dynamic = 'force-dynamic';

export async function GET(
  request: Request,
  { params }: { params: Promise<{ name: string }> },
) {
  const { name } = await params;
  return sitemapResponse(request, (origin) => sitemapFile(origin, name));
}
