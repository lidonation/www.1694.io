import config from '@payload-config';
import { createHash } from 'node:crypto';
import { getPayload } from 'payload';
import { parseContent, workstreamsSlug } from '../../../workstreams/content';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const headers = new Headers({ 'Cache-Control': 'no-store' });
  try {
    const payload = await getPayload({ config });
    const doc = await payload.findGlobal({ slug: workstreamsSlug, draft: false, depth: 0, select: { content: true, _status: true } });
    if (doc._status !== 'published') return new Response(null, { status: 404, headers });
    const body = JSON.stringify(parseContent(doc.content));
    const etag = `"${createHash('sha256').update(body).digest('hex')}"`;
    headers.set('ETag', etag);
    if (request.headers.get('if-none-match') === etag) return new Response(null, { status: 304, headers });
    headers.set('Content-Type', 'application/json');
    return new Response(body, { headers });
  } catch {
    return new Response(null, { status: 503, headers });
  }
}
