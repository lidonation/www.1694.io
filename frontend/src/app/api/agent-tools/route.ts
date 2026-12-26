import { agentToolsEnabled } from '@/lib/agentTools.server';

export const dynamic = 'force-dynamic';

/** Whether a page may offer the agent tools. Static pages cannot carry this. */
export async function GET() {
  return Response.json(
    { enabled: await agentToolsEnabled() },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
