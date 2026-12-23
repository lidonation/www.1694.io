import { ServiceUnavailableException } from '@nestjs/common';
import { z } from 'zod';
import type { BlockfrostService } from '../../blockfrost/blockfrost.service';
import { GatewayGovernanceUnavailable } from '../../action-surveys/shared/gateway-governance';

/** A place in the activity feed, newest first by time, then kind and ID. */
type ActivityPosition = { time: string; kind: string; id: string };

const hash = z.string().regex(/^[0-9a-f]{64}$/);
const index = z.number().int().min(0).max(2_147_483_647);
const event = z
  .object({
    kind: z.enum(['poll_published', 'poll_response']),
    tx_hash: hash,
    index,
    at: z.number().int().min(0).max(253_402_300_799),
    epoch: index,
    survey_tx_hash: hash,
    survey_index: index,
    title: z.string().max(4096),
  })
  .refine(
    (row) =>
      row.kind !== 'poll_published' ||
      (row.tx_hash === row.survey_tx_hash && row.index === row.survey_index),
  );
export type PollEvent = z.infer<typeof event>;
const cursor = z.string().regex(/^[A-Za-z0-9._~-]{1,1024}$/);
const PAGE = 100;
const MAX_PAGES = 30;
export const pollEventId = (row: PollEvent) => `${row.tx_hash}:${row.index}`;
export const pollRef = (row: PollEvent) => ({
  txHash: row.survey_tx_hash,
  index: row.survey_index,
  title: row.title,
});
export const pollTimestamp = (row: PollEvent) =>
  new Date(row.at * 1000).toISOString();
const kindId = (row: PollEvent) => `${row.kind}:${pollEventId(row)}`;
const unavailable = () =>
  new ServiceUnavailableException(
    'Poll activity is unavailable from the Cardano gateway.',
  );
type Query = {
  order: 'asc' | 'desc';
  at?: number;
  drep?: string;
  kind?: PollEvent['kind'];
};

/** Pulse is a live feed: keep its gateway pages a minute, not the 5-minute default. */
export const PULSE_CACHE = { ttl: 60 } as const;

/** Each request is verified by BlockfrostService. No responder identity enters this projection. */
export async function readPollEvents(
  chain: BlockfrostService,
  query: Query,
  stop?: (rows: readonly PollEvent[], nextTime: number) => boolean,
  restarted = false,
): Promise<PollEvent[]> {
  const rows: PollEvent[] = [];
  const cursors = new Set<string>();
  const ids = new Set<string>();
  let after: string | undefined;
  try {
    for (let page = 0; page < MAX_PAGES; page++) {
      const answer = await chain.readGatewayGovernance<unknown>(
        'surveys/activity',
        { ...query, limit: PAGE, ...(after ? { after, at: undefined } : {}) },
        undefined,
        PULSE_CACHE,
      );
      const data = z.array(event).max(PAGE).parse(answer.data);
      for (const row of data) {
        const last = rows.at(-1);
        if (
          (query.drep && row.kind !== 'poll_response') ||
          (query.kind && row.kind !== query.kind) ||
          ids.has(kindId(row)) ||
          (last &&
            (query.order === 'asc' ? last.at > row.at : last.at < row.at))
        )
          throw unavailable();
        if (stop?.(rows, row.at)) return rows;
        ids.add(kindId(row));
        rows.push(row);
      }
      if (answer.next_cursor == null) return rows;
      after = cursor.parse(answer.next_cursor);
      if (!data.length || cursors.has(after)) throw unavailable();
      cursors.add(after);
    }
  } catch (error) {
    if (
      !restarted &&
      error instanceof GatewayGovernanceUnavailable &&
      error.status === 409 &&
      after
    )
      return readPollEvents(chain, query, stop, true);
    throw unavailable();
  }
  throw unavailable();
}

/** The gateway orders equal-second rows by chain position; Pulse orders by kind and ID.
 * Read the complete boundary second before letting SQL cut the merged window. */
export async function readPollWindow(
  chain: BlockfrostService,
  drep: string | undefined,
  position: ActivityPosition | undefined,
  older: number,
  newer: number | null,
  head: boolean,
): Promise<PollEvent[]> {
  const time = position ? BigInt(position.time) : undefined;
  const at = time === undefined ? undefined : Number(time / 1_000_000n);
  const anchorKey = position ? `${position.kind}:${position.id}` : '';
  const read = (order: Query['order'], limit: number) => {
    let matches = 0;
    return readPollEvents(chain, { order, at, drep }, (rows, nextTime) => {
      const last = rows.at(-1);
      if (!last) {
        matches = 0;
        return false;
      }
      const t = BigInt(last.at) * 1_000_000n;
      if (
        time === undefined ||
        (order === 'desc'
          ? t < time || (t === time && kindId(last) < anchorKey)
          : t > time || (t === time && kindId(last) > anchorKey))
      )
        matches++;
      return matches >= limit && nextTime !== last.at;
    });
  };
  const [before, after] = await Promise.all([
    head ? ([] as PollEvent[]) : read('desc', older),
    newer === null ? ([] as PollEvent[]) : read('asc', newer),
  ]);
  return [
    ...new Map([...before, ...after].map((row) => [kindId(row), row])).values(),
  ];
}
