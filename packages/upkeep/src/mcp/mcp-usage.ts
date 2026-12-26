import type Redis from 'ioredis';

/**
 * How often each MCP tool is called, how the calls end and how long they take
 * (#859). The API writes it and the queue pods publish it as metrics. It never
 * holds an input, a question or anything about the client.
 */
const KEY = 'mcp:usage';
/** Everything outside the queue database has to expire; each call renews it. */
const KEPT_SECONDS = 90 * 24 * 60 * 60;

export type McpCall = {
  /** A name from the catalogue, never one a client made up. */
  tool: string;
  /** `ok`, or the reason there was no result. */
  outcome: string;
  milliseconds: number;
};

export type McpUsage = {
  calls: { tool: string; outcome: string; count: number }[];
  time: { tool: string; milliseconds: number }[];
};

export async function recordMcpCall(
  redis: Pick<Redis, 'multi'>,
  { tool, outcome, milliseconds }: McpCall,
): Promise<void> {
  await redis
    .multi()
    .hincrby(KEY, `calls/${tool}/${outcome}`, 1)
    .hincrby(KEY, `ms/${tool}`, Math.round(milliseconds))
    .expire(KEY, KEPT_SECONDS)
    .exec();
}

export async function readMcpUsage(
  redis: Pick<Redis, 'hgetall'>,
): Promise<McpUsage> {
  const usage: McpUsage = { calls: [], time: [] };
  const saved = Object.entries(await redis.hgetall(KEY));
  for (const [field, value] of saved.sort(([a], [b]) => (a < b ? -1 : 1))) {
    const [kind, tool, outcome] = field.split('/');
    if (kind === 'calls')
      usage.calls.push({ tool, outcome, count: Number(value) });
    else usage.time.push({ tool, milliseconds: Number(value) });
  }
  return usage;
}
