import { entries, reset } from '@/capture/registry.mjs';
export const dynamic = 'force-dynamic';
export function GET() {
  return Response.json(entries(), { headers: { 'Cache-Control': 'no-store' } });
}

export function DELETE() {
  reset();
  return new Response(null, { status: 204 });
}
