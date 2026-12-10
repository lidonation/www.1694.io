import { drepIdAliasKey } from '../governance/drep-stake.util';
import {
  ACTIVITY_EVENTS_PAGE,
  type ActivityVote,
  type ActivityVoteParameters,
  type GatewayActivity,
} from '../governance/gateway-activity';

/** Feed order of votes: time, then ID by code point (the feed's `COLLATE "C"`). */
export const byTimeThenId = (
  a: Pick<ActivityVote, 'time' | 'id'>,
  b: Pick<ActivityVote, 'time' | 'id'>,
) => a.time - b.time || Number(a.id > b.id) - Number(a.id < b.id);

/** The anchor of one gateway read: the continuation cursor, else the Unix second, else none. */
function anchorOf(after: string | undefined, at: number | undefined) {
  if (after) return { after };
  if (at !== undefined) return { at };
  return {};
}

/** Pages one window may read in each direction; a head poll stops there. */
export const VOTE_WINDOW_PAGES = 10;

/**
 * The credential hash of each voter, keyed by its gateway ID, so the feed can
 * name a DRep whose stored ID is spelled differently (CIP-105 vs CIP-129).
 */
export function voterHashes(
  votes: Pick<ActivityVote, 'voter'>[],
): Record<string, string> {
  const hashes: Record<string, string> = {};
  for (const { voter } of votes) {
    const key = drepIdAliasKey(voter);
    if (key.startsWith('hex:')) hashes[voter] = key.slice(4);
  }
  return hashes;
}

/**
 * Votes read in one direction from an anchor until `wanted` of them count,
 * plus every vote at the same time as the last counted one, so a page edge
 * never splits a timestamp. Later pages pass the gateway's `after` cursor
 * through with the same filters, order and limit.
 */
async function collect(
  activity: GatewayActivity,
  parameters: ActivityVoteParameters,
  options: {
    order: 'asc' | 'desc';
    at?: number;
    wanted: number;
    keep: (vote: ActivityVote) => boolean;
    counts: (vote: ActivityVote) => boolean;
  },
): Promise<ActivityVote[]> {
  const { order, at, wanted, keep, counts } = options;
  const votes: ActivityVote[] = [];
  if (wanted <= 0) return votes;
  const limit = Number.isFinite(wanted)
    ? Math.min(wanted + 1, ACTIVITY_EVENTS_PAGE)
    : ACTIVITY_EVENTS_PAGE;
  let counted = 0;
  let edge: number | undefined;
  let after: string | undefined;
  for (let pages = 0; pages < VOTE_WINDOW_PAGES; pages++) {
    const page = await activity.votes(parameters, {
      order,
      limit,
      ...anchorOf(after, at),
    });
    for (const vote of page.votes) {
      if (!keep(vote)) continue;
      if (edge !== undefined && vote.time !== edge) return votes;
      votes.push(vote);
      if (counts(vote) && ++counted === wanted) edge = vote.time;
    }
    if (!page.next) return votes;
    after = page.next;
  }
  return votes;
}

/**
 * The votes one feed query can read: `older` votes before the position and
 * `newer` after it, ties included, plus the newest vote for the feed's head;
 * a head poll reads every vote from the position on. The query derives the
 * same window from these rows. Positions are in microseconds; the gateway
 * anchors on whole seconds, so each anchor is widened and trimmed here.
 */
export async function readVoteWindow(
  activity: GatewayActivity,
  parameters: ActivityVoteParameters,
  options: {
    head: boolean;
    since: number | null;
    older: number;
    newer: number | null;
  },
): Promise<ActivityVote[]> {
  const { head, since, older, newer } = options;
  if (head) {
    if (since === null) return [];
    return collect(activity, parameters, {
      order: 'asc',
      at: Math.floor(since / 1e6),
      wanted: Infinity,
      keep: (v) => v.time >= since,
      counts: () => true,
    });
  }
  const reads = [
    collect(activity, parameters, {
      order: 'desc',
      at: since === null ? undefined : Math.ceil(since / 1e6),
      wanted: older,
      keep: (v) => since === null || v.time <= since,
      counts: (v) => since === null || v.time < since,
    }),
  ];
  if (since !== null) {
    if (newer !== null)
      reads.push(
        collect(activity, parameters, {
          order: 'asc',
          at: Math.floor(since / 1e6),
          wanted: newer,
          keep: (v) => v.time >= since,
          counts: (v) => v.time > since,
        }),
      );
    reads.push(
      activity
        .votes(parameters, { order: 'desc', limit: 1 })
        .then((page) => page.votes),
    );
  }
  const byId = new Map<string, ActivityVote>();
  for (const vote of (await Promise.all(reads)).flat()) byId.set(vote.id, vote);
  return [...byId.values()].sort(byTimeThenId);
}
