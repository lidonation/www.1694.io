import { blake2bHex } from 'blakejs';
import { z } from 'zod';
import type { BlockfrostService } from '../blockfrost/blockfrost.service';
import type { DRepRationaleRate } from '../common/drep-scorecard.types';
import { mapBounded } from './gateway-actions';

const pageSize = 100;
const maxPages = 10;
const maxAnchors = 128;
const count = z.number().int().nonnegative();
const hash = z.string().regex(/^[0-9a-f]{64}$/);
const votesPage = z
  .array(
    z.object({
      voter: z.string(),
      voter_role: z.literal('drep'),
      tx_hash: hash,
      cert_index: count,
      epoch: count,
      anchor_hash: hash.nullable(),
      anchor_url: z.string().nullable(),
    }),
  )
  .max(pageSize);
const anchorRows = z
  .array(
    z.object({
      url: z.string(),
      hash,
      anchor_type: z.string(),
      bytes: z.string().nullable(),
    }),
  )
  .max(20);

/** Gateway reads one API instance may spend on rationale rates per hour. */
export const RATIONALE_HOURLY_READS = 600;
const HOUR_MS = 60 * 60_000;

/**
 * A public profile can cost one read per vote page plus one per distinct
 * anchor, all from the daily Cardano budget shared with live reads. Reads are
 * reserved before they start, so an exhausted hour fails without spending any.
 */
export function hourlyReadBudget(
  limit = RATIONALE_HOURLY_READS,
  now: () => number = Date.now,
): (reads: number) => boolean {
  let window = { start: -Infinity, used: 0 };
  return (reads) => {
    const time = now();
    if (time - window.start >= HOUR_MS) window = { start: time, used: 0 };
    if (window.used + reads > limit) return false;
    window.used += reads;
    return true;
  };
}

export async function readDRepRationaleRate(
  chain: BlockfrostService,
  voter: string,
  reserve: (reads: number) => boolean = () => true,
): Promise<DRepRationaleRate> {
  const spend = (reads: number) => {
    if (!reserve(reads)) throw new Error('DRep rationale read budget spent');
  };
  const signal = AbortSignal.timeout(8_000);
  const votes = new Set<string>();
  const anchors = new Map<string, Map<string, number>>();
  const seen = new Set<string>();
  let after: string | null = null;
  let epoch: number | undefined;
  for (let i = 0; i < maxPages; i++) {
    spend(1);
    const page = await chain.readGatewayGovernance<unknown>(
      'votes',
      {
        voter,
        voter_role: 'drep',
        limit: pageSize,
        ...(after ? { after } : {}),
      },
      signal,
    );
    epoch ??= page.epoch;
    if (epoch < 1 || page.epoch !== epoch)
      throw new Error('DRep vote snapshot changed');
    for (const row of votesPage.parse(page.data)) {
      if (row.voter !== voter || row.epoch > epoch)
        throw new Error('Unexpected DRep vote');
      if (row.epoch === epoch) continue;
      const key = `${row.tx_hash}#${row.cert_index}`;
      if (votes.has(key)) throw new Error('Duplicate DRep vote');
      votes.add(key);
      if (row.anchor_hash && row.anchor_url) {
        const urls = anchors.get(row.anchor_hash) ?? new Map<string, number>();
        urls.set(row.anchor_url, (urls.get(row.anchor_url) ?? 0) + 1);
        anchors.set(row.anchor_hash, urls);
      }
    }
    after = page.next_cursor ?? null;
    if (after === null) break;
    if (typeof after !== 'string' || !after || seen.has(after))
      throw new Error('Invalid DRep vote cursor');
    seen.add(after);
  }
  if (after !== null || anchors.size > maxAnchors || epoch === undefined)
    throw new Error('DRep rationale read exceeded its budget');
  spend(anchors.size);

  const verified = await mapBounded([...anchors], async ([hash, urls]) => {
    const page = await chain.readGatewayGovernance<unknown>(
      `anchors/${hash}`,
      {},
      signal,
    );
    if (page.epoch < epoch)
      throw new Error('DRep anchor snapshot is behind the vote snapshot');
    const matches = new Set<string>();
    for (const row of anchorRows.parse(page.data)) {
      if (
        row.hash !== hash ||
        row.anchor_type !== 'vote' ||
        !urls.has(row.url) ||
        !row.bytes
      )
        continue;
      if (!/^\\x(?:[a-f0-9]{2})+$/i.test(row.bytes)) continue;
      if (
        blake2bHex(Buffer.from(row.bytes.slice(2), 'hex'), undefined, 32) ===
        hash
      )
        matches.add(row.url);
    }
    return [...matches].reduce((total, url) => total + (urls.get(url) ?? 0), 0);
  });
  return {
    snapshotEpoch: epoch - 1,
    verified: verified.reduce((total, n) => total + n, 0),
    votes: votes.size,
  };
}
