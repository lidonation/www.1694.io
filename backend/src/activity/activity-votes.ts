import { resolveActionId } from '../governance/action-id';
import { drepIdAliasKey } from '../governance/drep-stake.util';
import type { GatewayVote } from '../governance/gateway-votes';

/** A DRep's latest vote on one action, as the activity feed shows it. */
export interface FeedVote {
  id: string;
  /** Microseconds since the Unix epoch, as the feed orders events. */
  time: number;
  voter: string;
  proposal_id: string;
  ref: string;
  vote: string;
  block_time: string;
  anchor_url: string | null;
  anchor_hash: string | null;
}

const latestByLog = new WeakMap<GatewayVote[], FeedVote[]>();

const actionRef = (id: string) => {
  try {
    return resolveActionId(id);
  } catch {
    return null;
  }
};

/** Microseconds of an ISO time, keeping any digits below the millisecond. */
const micros = (iso: string) =>
  Date.parse(iso) * 1000 +
  Number((/\.\d{3}(\d{1,3})/.exec(iso)?.[1] ?? '').padEnd(3, '0'));

/** Each DRep's latest vote per action, oldest first; a replaced vote is not an event of its own. */
export function latestVotes(log: GatewayVote[]): FeedVote[] {
  const known = latestByLog.get(log);
  if (known) return known;
  const latest = new Map<string, GatewayVote>();
  for (const vote of log)
    latest.set(JSON.stringify([vote.voter, vote.proposal_id]), vote);
  const votes = [...latest.values()]
    .map((v) => ({
      id: `${v.tx_hash}:${v.cert_index}`,
      time: micros(v.voted_at),
      voter: v.voter,
      proposal_id: v.proposal_id,
      ref: `${v.proposal_tx_hash}#${v.proposal_cert_index}`,
      vote: v.vote,
      block_time: v.voted_at,
      anchor_url: v.anchor_url,
      anchor_hash: v.anchor_hash,
    }))
    .filter((v) => Number.isFinite(v.time))
    .sort(
      (a, b) => a.time - b.time || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
    );
  latestByLog.set(log, votes);
  return votes;
}

/** The votes a feed filter keeps; `typeOf` names each action's ledger type. */
export function filterVotes(
  votes: FeedVote[],
  filter: { drep?: string; action?: string; type?: string },
  typeOf: (ref: string) => string | undefined,
): FeedVote[] {
  const action = filter.action ? actionRef(filter.action) : undefined;
  if (filter.action && !action) return [];
  // A DRep is matched by credential, so CIP-105 and CIP-129 IDs both find it.
  const drep = filter.drep ? drepIdAliasKey(filter.drep) : undefined;
  return votes.filter(
    (v) =>
      (!drep || drepIdAliasKey(v.voter) === drep) &&
      (!action || v.ref === action) &&
      (!filter.type || typeOf(v.ref) === filter.type),
  );
}

/**
 * The credential hash of each voter, keyed by its gateway ID, so the feed can
 * name a DRep whose stored ID is spelled differently (CIP-105 vs CIP-129).
 */
export function voterHashes(votes: FeedVote[]): Record<string, string> {
  const hashes: Record<string, string> = {};
  for (const { voter } of votes) {
    const key = drepIdAliasKey(voter);
    if (key.startsWith('hex:')) hashes[voter] = key.slice(4);
  }
  return hashes;
}

/**
 * The votes one feed query can read: every vote from `older` rows before the
 * position to `newer` rows after it, ties included, plus the newest vote for
 * the feed's head. The query derives the same window from these rows.
 */
export function windowVotes(
  votes: FeedVote[],
  options: {
    head: boolean;
    since: number | null;
    older: number;
    newer: number | null;
  },
): FeedVote[] {
  const { head, since, older, newer } = options;
  if (head) return votes.filter((v) => since === null || v.time >= since);
  const newest = votes.at(-1);
  let low: number | undefined;
  let high = Infinity;
  if (since === null) low = votes.at(-older)?.time ?? votes[0]?.time;
  else {
    const before = votes.filter((v) => v.time < since);
    const after = votes.filter((v) => v.time > since);
    low = Math.min(since, before.at(-older)?.time ?? before[0]?.time ?? since);
    if (newer !== null)
      high = Math.max(
        since,
        after.at(Math.min(newer, after.length) - 1)?.time ?? since,
      );
  }
  const window =
    low === undefined
      ? []
      : votes.filter((v) => v.time >= low && v.time <= high);
  return newest && window.at(-1) !== newest ? [...window, newest] : window;
}

/** Votes per activity epoch, counted as the feed places them. */
export function votesPerEpoch(
  votes: FeedVote[],
  anchorMs: number,
  epochMs: number,
): Map<number, number> {
  const counts = new Map<number, number>();
  for (const v of votes) {
    const epoch = Math.floor((v.time / 1000 - anchorMs) / epochMs);
    counts.set(epoch, (counts.get(epoch) ?? 0) + 1);
  }
  return counts;
}
