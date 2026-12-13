import { drepIdAliasKey } from '../governance/drep-stake.util';
import {
  ACTIVITY_DELEGATIONS_PAGE,
  ACTIVITY_EVENTS_PAGE,
  type ActivityDelegation,
  type ActivityVote,
  type ActivityVoteParameters,
  type EventsPage,
  type GatewayActivity,
} from '../governance/gateway-activity';

interface Timed {
  id: string;
  time: number;
}
interface ReadPage<T> {
  (page: EventsPage): Promise<{ items: T[]; next: string | null }>;
  /** The largest page the route answers within its read budget. */
  size?: number;
}

/** Feed order of events: time, then ID by code point (the feed's `COLLATE "C"`). */
export const byTimeThenId = (a: Timed, b: Timed) =>
  a.time - b.time || Number(a.id > b.id) - Number(a.id < b.id);

/** The anchor of one gateway read: the continuation cursor, else the Unix second, else none. */
function anchorOf(after: string | undefined, at: number | undefined) {
  if (after) return { after };
  if (at !== undefined) return { at };
  return {};
}

/** Pages one window may read in each direction at the full page size; a head poll stops there. */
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
 * Events read in one direction from an anchor until `wanted` of them count,
 * plus every event at the same time as the last counted one, so a page edge
 * never splits a timestamp. Later pages pass the gateway's `after` cursor
 * through with the same filters, order and limit.
 */
async function collect<T extends Timed>(
  read: ReadPage<T>,
  options: {
    order: 'asc' | 'desc';
    at?: number;
    wanted: number;
    keep: (event: T) => boolean;
    counts: (event: T) => boolean;
    /** Ends the read at the first event past the range. */
    stop?: (event: T) => boolean;
    /** Read whole gateway pages, for ranges where many events may share one time. */
    fullPages?: boolean;
  },
): Promise<T[]> {
  const { order, at, wanted, keep, counts, stop, fullPages } = options;
  const votes: T[] = [];
  if (wanted <= 0) return votes;
  const size = read.size ?? ACTIVITY_EVENTS_PAGE;
  const limit =
    Number.isFinite(wanted) && !fullPages ? Math.min(wanted + 1, size) : size;
  // Smaller pages get more of them, so every route reaches as many events.
  const maxPages = Math.ceil((VOTE_WINDOW_PAGES * ACTIVITY_EVENTS_PAGE) / size);
  let counted = 0;
  let edge: number | undefined;
  let after: string | undefined;
  for (let pages = 0; pages < maxPages; pages++) {
    const page = await read({ order, limit, ...anchorOf(after, at) });
    for (const vote of page.items) {
      if (stop?.(vote)) return votes;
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

const DAY = 86_400_000_000;
const dayStart = (time: number) => Math.floor(time / DAY) * DAY;

/**
 * The events one feed query can read: `older` rows before the position and
 * `newer` after it, ties included, plus the newest event for the feed's head;
 * a head poll reads every event from the position on. `row` (made fresh for
 * each direction) says whether an event is a feed row of its own, so grouped
 * events are counted once; `wholeDays` widens the window to whole UTC days so
 * every group is complete. Positions are in microseconds; the gateway anchors
 * on whole seconds, so each anchor is widened and trimmed here.
 */
async function readWindow<T extends Timed>(
  read: ReadPage<T>,
  options: WindowOptions,
  row: () => (event: T) => boolean = () => () => true,
  wholeDays = false,
): Promise<T[]> {
  const { head, since, older, newer } = options;
  if (head) {
    if (since === null) return [];
    const from = wholeDays ? dayStart(since) : since;
    return collect(read, {
      order: 'asc',
      at: Math.floor(from / 1e6),
      wanted: Infinity,
      keep: (v) => v.time >= from,
      counts: () => true,
    });
  }
  const olderRow = row();
  const reads = [
    collect(read, {
      order: 'desc',
      at: since === null ? undefined : Math.ceil(since / 1e6),
      wanted: older,
      keep: (v) => since === null || v.time <= since,
      counts: (v) => (since === null || v.time < since) && olderRow(v),
    }),
  ];
  if (since !== null) {
    if (newer !== null) {
      const newerRow = row();
      reads.push(
        collect(read, {
          order: 'asc',
          at: Math.floor(since / 1e6),
          wanted: newer,
          keep: (v) => v.time >= since,
          counts: (v) => v.time > since && newerRow(v),
        }),
      );
    }
  }
  const latest =
    since === null
      ? Promise.resolve<T[]>([])
      : read({ order: 'desc', limit: 1 }).then((page) => page.items);
  const events = (await Promise.all(reads)).flat();
  if (wholeDays && events.length) {
    const times = events.map((e) => e.time);
    const low = dayStart(Math.min(...times));
    const edges = [
      collect(read, {
        order: 'desc',
        at: Math.ceil(Math.min(...times) / 1e6),
        wanted: Infinity,
        keep: () => true,
        counts: () => true,
        stop: (v) => v.time < low,
      }),
    ];
    // The position's own day too: a group there spans both sides of it.
    const top = Math.max(...times, since ?? -Infinity);
    const high = dayStart(top) + DAY;
    edges.push(
      collect(read, {
        order: 'asc',
        at: Math.floor(top / 1e6),
        wanted: Infinity,
        keep: () => true,
        counts: () => true,
        stop: (v) => v.time >= high,
      }),
    );
    events.push(...(await Promise.all(edges)).flat());
  }
  events.push(...(await latest));
  const byId = new Map<string, T>();
  for (const event of events) byId.set(event.id, event);
  return [...byId.values()].sort(byTimeThenId);
}

interface WindowOptions {
  head: boolean;
  since: number | null;
  older: number;
  newer: number | null;
}

export const readVoteWindow = (
  activity: GatewayActivity,
  parameters: ActivityVoteParameters,
  options: WindowOptions,
): Promise<ActivityVote[]> =>
  readWindow(
    (page) =>
      activity
        .votes(parameters, page)
        .then(({ votes, next }) => ({ items: votes, next })),
    options,
  );

const delegationPages = (
  activity: GatewayActivity,
  parameters: ActivityVoteParameters,
): ReadPage<ActivityDelegation> =>
  Object.assign(
    (page: EventsPage) =>
      activity
        .delegations(parameters, page)
        .then(({ delegations, next }) => ({ items: delegations, next })),
    { size: ACTIVITY_DELEGATIONS_PAGE },
  );

/** How the feed shows delegations: the minimum amount and whether small ones are grouped by UTC day. */
export interface DelegationView {
  minimumLovelace: bigint | null;
  grouped: boolean;
  smallLovelace: bigint;
}

/** Whether a delegation passes the feed minimum; an amount the gateway does not serve passes. */
const shown = (d: ActivityDelegation, view: DelegationView) =>
  view.minimumLovelace === null ||
  d.amount_lovelace === null ||
  BigInt(d.amount_lovelace) >= view.minimumLovelace;
const small = (d: ActivityDelegation, view: DelegationView) =>
  d.amount_lovelace !== null && BigInt(d.amount_lovelace) < view.smallLovelace;

/**
 * The feed's vote delegations in the same window votes are read in, counting
 * a grouped day of small delegations as one row and reading it whole.
 */
export const readDelegationWindow = (
  activity: GatewayActivity,
  parameters: ActivityVoteParameters,
  options: WindowOptions,
  view: DelegationView,
): Promise<ActivityDelegation[]> =>
  readWindow(
    delegationPages(activity, parameters),
    options,
    () => {
      const days = new Set<number>();
      return (d) => {
        if (!shown(d, view)) return false;
        if (!view.grouped || !small(d, view)) return true;
        const day = dayStart(d.time);
        if (days.has(day)) return false;
        days.add(day);
        return true;
      };
    },
    view.grouped,
  );

/**
 * Small delegations of one UTC day older than `before` (microseconds), newest
 * first, up to `wanted` plus ties, for a delegation group's members.
 */
export async function readDelegationDay(
  activity: GatewayActivity,
  parameters: ActivityVoteParameters,
  day: string,
  before: Timed | null,
  wanted: number,
  view: DelegationView,
): Promise<ActivityDelegation[]> {
  const start = Date.parse(`${day}T00:00:00Z`) * 1000;
  const end = start + DAY;
  const until = before === null ? end : Math.min(before.time, end);
  const member = (d: ActivityDelegation) => shown(d, view) && small(d, view);
  // Members older than the cursor, in the query's (time, id) order.
  const older = (d: ActivityDelegation) =>
    before === null || byTimeThenId(d, before) < 0;
  const rows = await collect(delegationPages(activity, parameters), {
    order: 'desc',
    at: Math.ceil(until / 1e6),
    wanted,
    keep: (d) => d.time < end && member(d) && older(d),
    counts: () => true,
    stop: (d) => d.time < start,
    fullPages: true,
  });
  return rows.sort(byTimeThenId).reverse();
}
