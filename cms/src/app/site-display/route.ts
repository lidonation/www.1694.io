import config from '@payload-config';
import { getPayload } from 'payload';
import { projectSiteDisplay } from '../../site-display.contract';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const headers = { 'Cache-Control': 'no-store' };
  try {
    const locale = new URL(request.url).searchParams.get('locale') ?? 'en';
    const payload = await getPayload({ config });
    const doc = await payload.findGlobal({ slug: 'site-display', draft: false, overrideAccess: true, depth: 0 });
    return Response.json(projectSiteDisplay(doc, locale, Date.now()), { headers });
  } catch {
    return new Response(null, { status: 503, headers });
  }
}
