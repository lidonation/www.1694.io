import config from '@payload-config';
import { getPayload } from 'payload';

export const dynamic = 'force-dynamic';

export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const headers = { 'Cache-Control': 'no-store' };
  if (slug.length > 100 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return new Response(null, { status: 404, headers });
  try {
    const payload = await getPayload({ config });
    const { docs: [doc] } = await payload.find({
      collection: 'publications', overrideAccess: true, depth: 0, limit: 1,
      select: { slug: true, title: true, body: true }, where: { slug: { equals: slug } },
    });
    if (!doc) return new Response(null, { status: 404, headers });
    return Response.json({ slug: doc.slug, title: doc.title, body: doc.body }, { headers });
  } catch {
    return new Response(null, { status: 503, headers });
  }
}
