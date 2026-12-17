import config from '@payload-config';
import { getPayload } from 'payload';

export async function GET() {
  try {
    const payload = await getPayload({ config });
    await payload.count({ collection: 'staff', overrideAccess: true });
    await payload.count({ collection: 'publications', overrideAccess: true });
    return new Response(null, { status: 204 });
  } catch {
    return new Response(null, { status: 503 });
  }
}
