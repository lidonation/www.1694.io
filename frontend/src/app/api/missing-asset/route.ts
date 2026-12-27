export const dynamic = 'force-dynamic';

/**
 * Next.js would let the locale catch-all answer for a missing script or
 * image with a page cacheable for a year. During a rollout a CDN then keeps
 * that 404 after the new pods serve the file, and every page that needs it
 * breaks. `next.config.js` sends those requests here.
 */
export function GET() {
  return new Response('Not Found', {
    status: 404,
    headers: {
      'Cache-Control': 'no-store',
      'Content-Type': 'text/plain; charset=utf-8',
    },
  });
}
