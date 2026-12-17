import config from '@payload-config';
import { getPayload } from 'payload';
import { authorizedReader, projectRevision, runtimeNetwork } from '../../../runtime-config';

export const dynamic = 'force-dynamic';

/** Current runtime settings revision for the app backend; token-protected, never public. */
export async function GET(request: Request) {
  const headers = { 'Cache-Control': 'no-store' };
  const network = runtimeNetwork();
  if (!network || !process.env.RUNTIME_CONFIG_READ_TOKEN) return new Response(null, { status: 404, headers });
  if (!authorizedReader(request.headers.get('authorization'))) return new Response(null, { status: 401, headers });
  try {
    const payload = await getPayload({ config });
    const { docs: [latest] } = await payload.find({
      collection: 'runtime-config-revisions', overrideAccess: true, depth: 0, limit: 1, sort: '-revision',
      select: { revision: true, basedOn: true, environment: true, reason: true, values: true, createdAt: true },
    });
    if (!latest) return Response.json({ current: null }, { headers });
    const current = projectRevision(latest, network);
    // A revision for another network means this database is misassigned; refuse it.
    if (!current) return new Response(null, { status: 503, headers });
    return Response.json({ current }, { headers });
  } catch {
    return new Response(null, { status: 503, headers });
  }
}
