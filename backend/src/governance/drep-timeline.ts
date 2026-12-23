import {
  pollEventId,
  pollRef,
  pollTimestamp,
  readPollEvents,
  type PollEvent,
} from '../activity/gateway-poll-activity';
import { loadGovernanceTallies } from './governance-tally-source';
import type { EpochCalendar } from '../common/epoch-calendar';
import {
  BadRequestException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { DataSource } from 'typeorm';
import type { BlockfrostService } from '../blockfrost/blockfrost.service';
import type { EpochGroup } from '../common/types';
import {
  TIMELINE_DEFAULT_MIN_ITEMS,
  TIMELINE_MAX_MIN_ITEMS,
  type TimelineOptions,
  type DRepTimelineEntry,
  type TimelineDelegationAvailability,
  type TimelineFilter,
} from '../common/drep-timeline.types';
import type { TimelineCoverage } from '../common/timeline-coverage.contract';
import { isVotingOption } from './drep-stake.util';
import { drepIdAliases } from './timeline-aliases';
import { resolveNoteVisibility } from '../note/note-visibility';
import { TIMELINE_SITE_SQL } from './drep-timeline.sql';
import type {
  ChainTimelineEvent,
  ChainTimelineRead,
  GatewayDRepTimeline,
} from './gateway-drep-timeline';
import type { GatewayActions } from './gateway-actions';
import {
  readActionSummaries,
  type ActionSummary,
} from '../governance-actions/action-summaries';
import { canonicalActionId, resolveActionId } from './action-id';
import { stakeDelegation } from '../note/stake-delegation';
import type {
  DelegationRead,
  GatewayDRepDelegations,
} from './gateway-drep-delegations';
import { HOME_DELEGATION_MIN_ADA } from '../activity/activity.types';
import type { BudgetBallotActivityReader } from '../actions-proposals/budget-ballot-activity';
import type { DrepGatewayReads } from '../voter/drep-gateway-reads';
import type { DelegationTarget } from '../common/drep-timeline.contract';

export function parseTimelineCursor(
  cursor: string | undefined,
  current: number,
): number {
  if (cursor === undefined) return current;
  if (!/^(0|[1-9]\d*)(?:_(?:older|newer))?$/.test(cursor))
    throw new BadRequestException('Expected an epoch cursor');
  const epoch = Number(cursor.split('_')[0]);
  if (!Number.isSafeInteger(epoch) || epoch > current)
    throw new BadRequestException('Cursor is beyond the recorded chain epoch');
  return epoch;
}

/**
 * The epoch window of one page. `through` asks for an exact window from the
 * anchor to that epoch, so a second source can fill the same epochs another
 * source already returned.
 */
export function selectTimelineEpochs(
  counts: { epoch: number; count: number }[],
  first: number,
  current: number,
  anchor: number,
  direction: 'older' | 'newer',
  minimum: number,
  through?: number,
): { start: number; end: number } {
  const step = direction === 'older' ? -1 : 1;
  const from = Math.max(first, anchor);
  if (through !== undefined) {
    const to = Math.min(current, Math.max(first, through));
    return { start: Math.min(from, to), end: Math.max(from, to) };
  }
  const byEpoch = new Map(counts.map((row) => [row.epoch, row.count]));
  let count = 0;
  let last = from;
  for (let epoch = from; epoch >= first && epoch <= current; epoch += step) {
    last = epoch;
    count += byEpoch.get(epoch) ?? 0;
    if (count >= minimum) break;
  }
  return { start: Math.min(from, last), end: Math.max(from, last) };
}

const newestFirst = (a: DRepTimelineEntry, b: DRepTimelineEntry): number =>
  Date.parse(b.timestamp) - Date.parse(a.timestamp) ||
  b.timestamp.localeCompare(a.timestamp) ||
  b.id.localeCompare(a.id);
const isDelegation = (entry: DRepTimelineEntry) =>
  ['delegation', 'undelegation', 'stake_change'].includes(entry.type);
/** As on Pulse: a movement at or above the floor stands alone; smaller or unknown ones fold into the day. */
const BUNDLE_FLOOR_LOVELACE = BigInt(HOME_DELEGATION_MIN_ADA) * 1_000_000n;
const bundles = (entry: DRepTimelineEntry) =>
  isDelegation(entry) &&
  !(
    entry.type !== 'stake_change' &&
    typeof entry.total_stake === 'string' &&
    /^\d+$/.test(entry.total_stake) &&
    BigInt(entry.total_stake) >= BUNDLE_FLOOR_LOVELACE
  );
const sum = (entries: DRepTimelineEntry[]): string | null => {
  let total = 0n;
  for (const entry of entries) {
    if (
      typeof entry.total_stake !== 'string' ||
      !/^\d+$/.test(entry.total_stake)
    )
      return null;
    total += BigInt(entry.total_stake);
  }
  return total.toString();
};
export function groupTimelineEntries(
  entries: DRepTimelineEntry[],
  start: number,
  end: number,
  calendar: EpochCalendar,
): (Omit<EpochGroup, 'items'> & { items: DRepTimelineEntry[] })[] {
  const groups: (Omit<EpochGroup, 'items'> & { items: DRepTimelineEntry[] })[] =
    [];
  const byEpoch = new Map<number, DRepTimelineEntry[]>();
  for (const entry of entries) {
    const members = byEpoch.get(entry.epochNo) ?? [];
    members.push(entry);
    byEpoch.set(entry.epochNo, members);
  }
  for (let epoch = end; epoch >= start; epoch--) {
    const events = byEpoch.get(epoch) ?? [];
    const days = new Map<string, DRepTimelineEntry[]>();
    for (const entry of events.filter(bundles)) {
      const day = new Date(entry.timestamp).toISOString().slice(0, 10);
      const members = days.get(day) ?? [];
      members.push(entry);
      days.set(day, members);
    }
    const items: DRepTimelineEntry[] = events.filter(
      (entry) => !bundles(entry),
    );
    for (const [day, members] of days) {
      members.sort(newestFirst);
      if (members.length === 1) {
        items.push(members[0]);
        continue;
      }
      const joined = sum(
        members.filter((entry) => entry.type === 'delegation'),
      );
      const left = sum(
        members.filter((entry) => entry.type === 'undelegation'),
      );
      items.push({
        type: 'bundled_delegations',
        bundleType: 'delegation',
        origin: 'chain',
        txHash: null,
        id: `bundle-${epoch}-${day}`,
        day,
        epochNo: epoch,
        timestamp: members[0].timestamp,
        count: members.length,
        joinedCount: members.filter((e) => e.type === 'delegation').length,
        leftCount: members.filter((e) => e.type === 'undelegation').length,
        stakeChangeCount: members.filter((e) => e.type === 'stake_change')
          .length,
        joinedLovelace: joined,
        leftLovelace: left,
        netLovelace:
          joined === null || left === null
            ? null
            : (BigInt(joined) - BigInt(left)).toString(),
        items: members,
      });
    }
    items.sort(newestFirst);
    groups.push({
      epochNo: epoch,
      startTime: new Date(calendar[0] + epoch * calendar[1]).toISOString(),
      endTime: new Date(calendar[0] + (epoch + 1) * calendar[1]).toISOString(),
      items,
    });
  }
  return groups;
}

/** A placed entry with the Show filter it answers to; `null` (profile events) matches every view. */
interface Placed {
  entry: DRepTimelineEntry;
  filter: TimelineFilter | null;
}
const PROFILE_TYPES: Record<
  Exclude<ChainTimelineEvent['kind'], 'vote'>,
  string
> = {
  registration: 'registration',
  retirement: 'retirement',
  update: 'metadata_update',
};
const STATUS: Record<ActionSummary['status'], string> = {
  voting: 'voting_open',
  ratified: 'ratified',
  enacted: 'enacted',
  expired: 'expired',
  dropped: 'dropped',
};
const titleCase = (vote: string) => vote[0].toUpperCase() + vote.slice(1);

/** The latest vote per action; a replaced vote is superseded, as on the Votes tab. */
export function latestChainVotes(
  events: ChainTimelineEvent[],
): ChainTimelineEvent[] {
  const latest = new Map<string, ChainTimelineEvent>();
  for (const event of events)
    if (event.kind === 'vote') latest.set(event.proposal_id, event);
  return events.filter(
    (event) => event.kind !== 'vote' || latest.get(event.proposal_id) === event,
  );
}

/** Chain entries in the shape the Timeline already renders. */
export function chainTimelineEntries(
  events: ChainTimelineEvent[],
  actions: Map<string, ActionSummary>,
): Placed[] {
  return latestChainVotes(events).map((event) => {
    const base = {
      id: event.key,
      eventType: event.kind === 'vote' ? 'vote' : PROFILE_TYPES[event.kind],
      origin: 'chain' as const,
      timestamp: new Date(event.at).toISOString(),
      epochNo: event.epoch,
      epoch: event.epoch,
      txHash: event.tx_hash,
    };
    if (event.kind !== 'vote')
      return {
        filter: null,
        entry: {
          ...base,
          type: PROFILE_TYPES[event.kind],
          tx_hash: event.tx_hash,
        },
      };
    const ref = resolveActionId(event.proposal_id);
    const action = actions.get(ref);
    const id = canonicalActionId(ref);
    return {
      filter: 'voting_activity',
      entry: {
        ...base,
        type: 'voting_activity',
        time_voted: base.timestamp,
        vote: titleCase(event.vote),
        gov_action_proposal_id: id,
        governance_type: action?.governanceType ?? null,
        rationale:
          event.anchor_url === null
            ? null
            : { url: event.anchor_url, hash: event.anchor_hash },
        action: {
          id,
          type: action?.governanceType ?? null,
          title: action?.title ?? null,
          status: action ? STATUS[action.status] : 'unknown',
        },
        proposal: {
          title: action?.title ?? null,
          abstract: null,
          type: action?.governanceType ?? null,
          txHash: action?.txHash ?? ref.split('#')[0],
        },
        expiration_epoch: action?.expirationEpoch ?? null,
        ratified_epoch: action?.ratifiedEpoch ?? null,
        enacted_epoch: action?.enactedEpoch ?? null,
        dropped_epoch: action?.droppedEpoch ?? null,
        expired_epoch: action?.expiredEpoch ?? null,
      },
    };
  });
}

/** Window, filter and group placed entries into one page of epochs. */
function windowEntries(
  placed: Placed[],
  filters: string[],
  start: number,
  current: number,
  cursor: number,
  options: TimelineOptions,
) {
  const matching = placed.filter(
    ({ entry, filter }) =>
      entry.epochNo >= start &&
      entry.epochNo <= current &&
      (!filters.length || filter === null || filters.includes(filter)),
  );
  const byEpoch = new Map<number, number>();
  for (const { entry } of matching)
    byEpoch.set(entry.epochNo, (byEpoch.get(entry.epochNo) ?? 0) + 1);
  const minimum = Math.max(
    1,
    Math.min(
      TIMELINE_MAX_MIN_ITEMS,
      options.minItems ?? TIMELINE_DEFAULT_MIN_ITEMS,
    ),
  );
  const range = selectTimelineEpochs(
    [...byEpoch].map(([epoch, count]) => ({ epoch, count })),
    start,
    current,
    cursor,
    options.loadDirection ?? 'older',
    minimum,
    options.throughEpoch,
  );
  return {
    range,
    matching: matching.length,
    entries: matching
      .filter(
        ({ entry }) =>
          entry.epochNo >= range.start && entry.epochNo <= range.end,
      )
      .map(({ entry }) => entry),
  };
}

interface SiteRow {
  epoch: number;
  filter: 'profile' | 'note';
  entry: DRepTimelineEntry;
}
/** Site claims and notes; a note is read only within the reader's resolved audience. */
export const TIMELINE_SITE_MAX = 10_000;
async function loadSiteEntries(
  db: DataSource,
  chain: BlockfrostService,
  voterId: string,
  current: number,
  calendar: EpochCalendar,
  options: TimelineOptions,
): Promise<Placed[]> {
  if (isVotingOption(voterId)) return [];
  const aliases = drepIdAliases(voterId);
  const visibility = await resolveNoteVisibility(
    db,
    aliases,
    options.readerStakeKey,
    options.readerStakeKey
      ? stakeDelegation(chain, options.readerStakeKey)
      : undefined,
  );
  const rows = await db.query<SiteRow[]>(TIMELINE_SITE_SQL, [
    aliases,
    visibility,
    current,
    calendar,
    TIMELINE_SITE_MAX + 1,
  ]);
  if (rows.length > TIMELINE_SITE_MAX)
    throw new ServiceUnavailableException(
      'This DRep has more 1694.io events than one Timeline read allows.',
    );
  return rows.map((row) => ({
    entry: row.entry,
    filter: row.filter === 'note' ? 'note' : null,
  }));
}

/**
 * One entry per frozen Ekklesia ballot the DRep voted in, at ballot close.
 * Bounded like site events, so one read cannot grow without limit.
 */
export async function loadBallotEntries(
  reader: Pick<BudgetBallotActivityReader, 'read'>,
  voterId: string,
  current: number,
  calendar: EpochCalendar,
): Promise<Placed[]> {
  const rows = await reader.read(voterId, TIMELINE_SITE_MAX + 1);
  if (rows.length > TIMELINE_SITE_MAX)
    throw new ServiceUnavailableException(
      'This DRep has more Ekklesia ballot entries than one Timeline read allows.',
    );
  return rows.flatMap((row) => {
    const epochNo = Math.floor(
      (Date.parse(row.closesAt) - calendar[0]) / calendar[1],
    );
    if (epochNo < 0 || epochNo > current) return [];
    return [
      {
        filter: 'budget_ballot' as const,
        entry: {
          id: `budget_ballot_vote:${row.id}`,
          type: 'budget_ballot_vote',
          timestamp: row.closesAt,
          epochNo,
          ballot: {
            id: row.ballotId,
            title: row.title,
            href: row.cycleHref,
            voted: row.voted,
            total: row.total,
          },
        },
      },
    ];
  });
}

async function loadChainEntries(
  timeline: GatewayDRepTimeline,
  actions: GatewayActions | undefined,
  voterId: string,
  current: number,
): Promise<{ read: ChainTimelineRead | null; placed: Placed[] }> {
  // Automatic options have only delegations, which have no verified gateway history.
  if (isVotingOption(voterId)) return { read: null, placed: [] };
  const read = await timeline.read(voterId);
  const refs = latestChainVotes(read.events).flatMap((event) =>
    event.kind === 'vote' ? [resolveActionId(event.proposal_id)] : [],
  );
  const summaries =
    refs.length && actions
      ? await readActionSummaries(actions, refs, current).catch(
          () => new Map<string, ActionSummary>(),
        )
      : new Map<string, ActionSummary>();
  return { read, placed: chainTimelineEntries(read.events, summaries) };
}

export interface TimelineSources {
  chain: BlockfrostService;
  timeline: GatewayDRepTimeline;
  actions?: GatewayActions;
  delegations?: GatewayDRepDelegations;
  /** Published names of the DReps delegators moved to or from. */
  names?: Pick<DrepGatewayReads, 'names'>;
  pollActivity?: boolean;
  /** Frozen Ekklesia ballot entries from local data; absent where those tables are not served. */
  ballots?: Pick<BudgetBallotActivityReader, 'read'>;
}
/** No verified delegation history was read for this answer. */
const DELEGATIONS_UNAVAILABLE: TimelineDelegationAvailability = {
  state: 'unavailable',
};

/** The gateway's `null` target means there was none: no earlier delegation, or a deregistration. */
function delegationTarget(id: string | null): DelegationTarget {
  if (id === null) return { kind: 'none' };
  if (id === 'drep_always_abstain') return { kind: 'always_abstain', id };
  if (id === 'drep_always_no_confidence')
    return { kind: 'always_no_confidence', id };
  if (id.startsWith('drep_always_')) return { kind: 'unknown' };
  return { kind: 'drep', id, name: null };
}

/** Delegation movements in the shape the Timeline already renders; amounts are the gateway's historical figure or null. */
export function delegationTimelineEntries(read: DelegationRead): Placed[] {
  return read.events.map((event) => {
    const arriving = event.direction === 'arrived';
    return {
      filter: 'delegation',
      entry: {
        id: event.key,
        type: arriving ? 'delegation' : 'undelegation',
        eventType: arriving ? 'delegation' : 'undelegation',
        origin: 'chain',
        timestamp: new Date(event.at).toISOString(),
        epochNo: event.epoch,
        epoch: event.epoch,
        txHash: event.tx_hash,
        tx_hash: event.tx_hash,
        stake_address: event.stake_address,
        total_stake: event.lovelace,
        ...(arriving
          ? { from: delegationTarget(event.previous_target) }
          : { to: delegationTarget(event.new_target) }),
      },
    };
  });
}

/**
 * What the read proves. A checkpoint behind the tip hides the epochs after it
 * (rounded down, so coverage is never overstated); a walk cut at the read bound
 * hides what is older than its last event.
 */
export function delegationAvailability(
  read: DelegationRead,
  calendar: EpochCalendar,
): TimelineDelegationAvailability {
  const cut = read.truncated && read.events.length > 0;
  if (read.throughSlot < read.slot) {
    const epochSlots = Math.max(1, Math.floor(calendar[1] / 1000));
    const behind = Math.ceil((read.slot - read.throughSlot) / epochSlots);
    const throughEpoch = Math.max(0, read.epoch - behind);
    // Both edges can hold at once; dropping the read bound would hide the older gap.
    return cut
      ? { state: 'behind', throughEpoch, fromEpoch: readBoundEpoch(read) + 1 }
      : { state: 'behind', throughEpoch };
  }
  if (cut) return { state: 'partial', fromEpoch: readBoundEpoch(read) + 1 };
  return { state: 'available' };
}

const firstRegistration = (read: ChainTimelineRead | null | undefined) => {
  const epochs = (read?.events ?? [])
    .filter((event) => event.kind === 'registration')
    .map((event) => event.epoch);
  return epochs.length ? Math.min(...epochs) : null;
};

/** The oldest epoch a walk cut at the read bound reached; it may be only partly read. */
const readBoundEpoch = (read: DelegationRead) =>
  Math.min(...read.events.map((event) => event.epoch));

/** Fills in names for the entries on this page only; one that cannot be read stays null. */
async function nameDelegationTargets(
  entries: DRepTimelineEntry[],
  reader: TimelineSources['names'],
) {
  const targets = entries.flatMap(({ from, to }) =>
    [from, to].filter((target) => target?.kind === 'drep'),
  );
  if (!reader || !targets.length) return;
  const names = await reader
    .names([...new Set(targets.map((target) => target.id))])
    .catch(() => new Map<string, null>());
  for (const target of targets) target.name = names.get(target.id) ?? null;
}

export async function loadDRepTimeline(
  db: DataSource,
  sources: TimelineSources,
  voterId: string,
  current: number,
  calendar: EpochCalendar,
  options: TimelineOptions = {},
) {
  const cursor = parseTimelineCursor(options.cursor, current);
  const source = options.sources ?? 'all';
  const direction = options.loadDirection ?? 'older';
  if (options.throughEpoch !== undefined) {
    if (
      options.throughEpoch > current ||
      (direction === 'older'
        ? options.throughEpoch > cursor
        : options.throughEpoch < cursor)
    )
      throw new BadRequestException(
        'throughEpoch must lie beyond the cursor in the load direction',
      );
  }
  const wantsPolls =
    sources.pollActivity &&
    source !== 'site' &&
    !isVotingOption(voterId) &&
    (!options.filterValues?.length ||
      options.filterValues.includes('poll_response'));
  const onlyPolls =
    options.filterValues?.length === 1 &&
    options.filterValues[0] === 'poll_response';
  const ballotReader =
    source !== 'chain' &&
    !isVotingOption(voterId) &&
    (!options.filterValues?.length ||
      options.filterValues.includes('budget_ballot'))
      ? sources.ballots
      : undefined;
  const onlyBallots =
    options.filterValues?.length === 1 &&
    options.filterValues[0] === 'budget_ballot';
  const delegationReader =
    source !== 'site' &&
    !isVotingOption(voterId) &&
    (!options.filterValues?.length ||
      options.filterValues.includes('delegation'))
      ? sources.delegations
      : undefined;
  const chainRead =
    source === 'site'
      ? Promise.resolve(null)
      : loadChainEntries(sources.timeline, sources.actions, voterId, current);
  // History runs from the DRep's first registration (all of it when that is
  // unknown), so older Timeline pages need no second read. A gateway failure
  // leaves the rest of the timeline intact and reports the gap.
  const delegationRead: Promise<DelegationRead | null> = delegationReader
    ? chainRead
        .catch(() => null)
        .then((loaded) =>
          delegationReader.read(
            voterId,
            Math.min(current, firstRegistration(loaded?.read) ?? 0),
            current,
          ),
        )
        .catch(() => null)
    : Promise.resolve(null);
  const [chain, site, polls, ballots] = await Promise.all([
    chainRead,
    source === 'chain'
      ? null
      : loadSiteEntries(db, sources.chain, voterId, current, calendar, options),
    wantsPolls
      ? readPollEvents(sources.chain, { drep: voterId, order: 'desc' }).catch(
          (error: unknown) => {
            // Poll responses alone cannot be answered with an empty list; anywhere
            // else the rest of the timeline is served and the gap is reported.
            if (onlyPolls) throw error;
            return null;
          },
        )
      : ([] as PollEvent[]),
    ballotReader
      ? loadBallotEntries(ballotReader, voterId, current, calendar).catch(
          (error: unknown) => {
            if (onlyBallots) throw error;
            return null;
          },
        )
      : ([] as Placed[]),
  ]);
  const delegations = await delegationRead;
  // A walk cut at the read bound never shows its partly read oldest epoch.
  const cutEpoch =
    delegations?.truncated && delegations.events.length
      ? readBoundEpoch(delegations)
      : -1;
  const movements: Placed[] = (
    delegations ? delegationTimelineEntries(delegations) : []
  ).filter(({ entry }) => entry.epochNo <= current && entry.epochNo > cutEpoch);
  const responses: Placed[] = (polls ?? [])
    .filter((row) => row.epoch <= current)
    .map((row) => ({
      filter: 'poll_response',
      entry: {
        id: `poll_response:${pollEventId(row)}`,
        type: 'poll_response',
        origin: 'chain',
        timestamp: pollTimestamp(row),
        epochNo: row.epoch,
        poll: pollRef(row),
      },
    }));
  const placed = [
    ...(chain?.placed ?? []),
    ...(site ?? []),
    ...responses,
    ...(ballots ?? []),
    ...movements,
  ];
  const registrations = (chain?.read?.events ?? []).filter(
    (event) => event.kind === 'registration',
  );
  const registrationEpoch = registrations.length
    ? Math.min(...registrations.map((event) => event.epoch))
    : null;
  const firstEpoch = placed.length
    ? Math.min(...placed.map(({ entry }) => entry.epochNo))
    : null;
  // A chain record starts at registration; 1694.io events alone start at their first.
  const recordStart = chain ? registrationEpoch : firstEpoch;
  const start = Math.max(
    0,
    Math.min(current, recordStart ?? firstEpoch ?? current),
  );
  const page = windowEntries(
    placed,
    options.filterValues ?? [],
    start,
    current,
    cursor,
    options,
  );
  const { range } = page;
  const [tallies] = await Promise.all([
    loadGovernanceTallies(
      db,
      sources.chain,
      page.entries.flatMap((entry) => (entry.action ? [entry.action.id] : [])),
    ),
    nameDelegationTargets(page.entries, sources.names),
  ]);
  for (const entry of page.entries) {
    const tally = entry.action && tallies.get(entry.action.id);
    if (tally) Object.assign(entry, tally);
  }
  const epochs = groupTimelineEntries(
    page.entries,
    range.start,
    range.end,
    calendar,
  );
  const read = chain?.read ?? null;
  const coverage: TimelineCoverage = {
    // The DRep route is not a history attestation; nothing here proves completeness.
    state: 'unknown',
    fromEpoch: recordStart,
    throughEpoch: null,
    updatedAt: null,
    stale: null,
  };
  return {
    source,
    updatedAt: read?.updatedAt ?? null,
    epoch: read?.epoch ?? null,
    coverage,
    chainEpoch: source === 'site' ? null : current,
    windowEpoch: current,
    freshnessReason:
      chain && read === null
        ? ('timeline_sync_marker_unavailable' as const)
        : null,
    epochs: direction === 'newer' ? epochs.toReversed() : epochs,
    firstEpoch: direction === 'newer' ? range.start : range.end,
    lastEpoch: direction === 'newer' ? range.end : range.start,
    registrationEpoch,
    recordStartEpoch: recordStart,
    emptyEpochs: epochs
      .filter((epoch) => epoch.items.length === 0)
      .map((epoch) => epoch.epochNo),
    hasActivity: placed.length > 0,
    matchingEventCount: page.matching,
    // The figures hook re-reads its source when the list was read at a later slot.
    figuresRevision: read ? String(read.slot) : null,
    nextCursor: range.start > start ? String(range.start - 1) : null,
    prevCursor: range.end < current ? String(range.end + 1) : null,
    appliedStartTime: calendar[0] + range.start * calendar[1],
    appliedEndTime: calendar[0] + (range.end + 1) * calendar[1],
    entries: [] as DRepTimelineEntry[],
    completeness: {
      stakeChanges: 'unavailable' as const,
      delegations: delegations
        ? delegationAvailability(delegations, calendar)
        : DELEGATIONS_UNAVAILABLE,
      unplacedVoteCount: 0,
      ...(polls === null && { pollResponses: 'unavailable' as const }),
      ...(ballots === null && { budgetBallots: 'unavailable' as const }),
    },
  };
}
