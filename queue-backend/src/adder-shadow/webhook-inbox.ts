import { IncomingMessage, ServerResponse } from 'node:http';
import { DataSource } from 'typeorm';
import type { EventSource, SourceRow } from './shadow-consumer';
import { shadowSchema } from './shadow-store';

/** Adder's per-entry limit for durable webhook deliveries. */
const MAX_BODY = 16 * 1024 * 1024;
const DELIVERY_ID = /^[\w.:-]{1,200}$/;

/**
 * Inbox for Adder's durable webhook output. Bodies are kept as text, so JSON escapes such as
 * `\u0000` (CIP-68 asset names) survive, unlike Adder's jsonb `postgres` output.
 */
export async function initInbox(db: DataSource, table: string): Promise<void> {
  const t = shadowSchema(table);
  await db.query(`CREATE TABLE IF NOT EXISTS ${t} (
    position bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    delivery_id text NOT NULL UNIQUE,
    body text NOT NULL,
    received_at timestamptz NOT NULL DEFAULT now())`);
}

export function inboxSource(db: DataSource, table: string): EventSource {
  const t = shadowSchema(table);
  return {
    read: async (after, limit) =>
      (
        await db.query<SourceRow[]>(
          `SELECT position::text AS position, body AS json FROM ${t}
           WHERE ${t}.position > $1 ORDER BY ${t}.position LIMIT $2`,
          [after, limit],
        )
      ).map((r) => ({ position: r.position, json: r.json })),
  };
}

const reply = (res: ServerResponse, status: number, message = '') => {
  res.writeHead(status, { 'content-type': 'text/plain' });
  res.end(message);
};

/**
 * Acknowledges a delivery only after it is committed; a replayed delivery ID is acknowledged
 * without a second row. Missing IDs and bad bodies get a 4xx, which Adder treats as terminal
 * and stops rather than skipping the event; storage failures get a 503 so Adder retries.
 */
export function inboxHandler(db: DataSource, table: string) {
  const t = shadowSchema(table);
  return (req: IncomingMessage, res: ServerResponse) => {
    const id = req.headers['x-adder-delivery-id'];
    if (req.method !== 'POST') return reply(res, 405);
    if (typeof id !== 'string' || !DELIVERY_ID.test(id))
      return reply(res, 400, 'durable delivery ID required');
    req.on('error', () => res.destroy());
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_BODY) req.destroy();
      else chunks.push(chunk);
    });
    req.on('end', () => {
      const body = Buffer.concat(chunks).toString('utf8');
      try {
        const parsed = JSON.parse(body) as { type?: unknown };
        if (typeof parsed?.type !== 'string') throw new Error('no type');
      } catch {
        return reply(res, 422, 'not an Adder event');
      }
      db.query(
        `INSERT INTO ${t} (delivery_id, body) VALUES ($1,$2) ON CONFLICT (delivery_id) DO NOTHING`,
        [id, body],
      ).then(
        () => reply(res, 204),
        () => reply(res, 503, 'inbox unavailable'),
      );
    });
  };
}
