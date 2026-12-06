import { STAKE_CHANGE_COVERAGE_SQL } from './delegator-stake.sql';
import { loadGovernanceTallies } from './governance-tally-source';
import { drepReadNetwork } from './stake-epoch-source';
import { ACTIVITY_EPOCH_DURATION_MS } from '../activity/activity.types';
import { BadRequestException } from '@nestjs/common';
import type { DataSource } from 'typeorm';
import type { BlockfrostService } from '../blockfrost/blockfrost.service';
import type { EpochGroup } from '../common/types';
import {
  TIMELINE_DEFAULT_MIN_ITEMS,
  TIMELINE_MAX_MIN_ITEMS,
  type TimelineOptions,
  type DRepTimelineEntry,
} from '../common/drep-timeline.types';
import { isVotingOption } from './drep-stake.util';
import { resolveTimelineAliases } from './timeline-aliases';
import { resolveNoteVisibility } from '../note/note-visibility';
import { timelineRecordSql } from './drep-timeline.sql';
import { getVoteFreshness } from './vote-freshness';
import {
  aggregateTimelineCoverage,
  timelineCoverageNetwork,
} from './timeline-coverage';
import type { TimelineSourceCoverage } from '../common/timeline-coverage.contract';

// Record start and coverage start must use the same public first-event boundary.
const FIRST_REGISTRATION_EPOCH_SQL = `(SELECT MIN(epoch) FROM drep_timeline_event WHERE drep_id=ANY($1) AND event_type='registration' AND epoch <= $4::integer)`;
const FIRST_DELEGATION_EPOCH_SQL = `(SELECT MIN(epoch) FROM drep_timeline_event WHERE drep_id=ANY($1) AND event_type='delegation' AND epoch <= $4::integer)`;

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

export function selectTimelineEpochs(
  counts: { epoch: number; count: number }[],
  first: number,
  current: number,
  anchor: number,
  direction: 'older' | 'newer',
  minimum: number,
): { start: number; end: number } {
  const step = direction === 'older' ? -1 : 1;
  const from = Math.max(first, anchor);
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
  anchorMs: number,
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
    for (const entry of events.filter(isDelegation)) {
      const day = new Date(entry.timestamp).toISOString().slice(0, 10);
      const members = days.get(day) ?? [];
      members.push(entry);
      days.set(day, members);
    }
    const items: DRepTimelineEntry[] = events.filter(
      (entry) => !isDelegation(entry),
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
      startTime: new Date(
        anchorMs + epoch * ACTIVITY_EPOCH_DURATION_MS,
      ).toISOString(),
      endTime: new Date(
        anchorMs + (epoch + 1) * ACTIVITY_EPOCH_DURATION_MS,
      ).toISOString(),
      items,
    });
  }
  return groups;
}

interface RecordInfo {
  figures_revision: string | null;
  registration_epoch: number | null;
  first_epoch: number | null;
  first_join_epoch: number | null;
  unplaced_vote_count: string;
  has_activity: boolean;
  matching_count: string;
  counts: { epoch: number; count: number }[];
}
export async function loadDRepTimeline(
  db: DataSource,
  chain: BlockfrostService,
  voterId: string,
  current: number,
  anchorMs: number,
  options: TimelineOptions = {},
  observedGatewayEpoch?: number,
) {
  const cursor = parseTimelineCursor(options.cursor, current);
  const aliases = await resolveTimelineAliases(db, voterId);
  const automatic = isVotingOption(voterId);
  const visibility = automatic
    ? ['everyone']
    : await resolveNoteVisibility(db, aliases, options.readerStakeKey);
  const parameters = [
    aliases,
    visibility,
    options.filterValues ?? [],
    current,
    anchorMs,
    automatic,
    drepReadNetwork() ?? null,
  ];
  const [record] = await db.query<RecordInfo[]>(
    `${timelineRecordSql()}
    SELECT (SELECT generation||':'||revision::text FROM timeline_figures_revision WHERE id=1) AS figures_revision,
      ${FIRST_REGISTRATION_EPOCH_SQL} AS registration_epoch,
      (SELECT MIN(epoch) FROM canonical WHERE epoch BETWEEN 0 AND $4::integer) AS first_epoch,
      ${FIRST_DELEGATION_EPOCH_SQL} AS first_join_epoch,
      (EXISTS(SELECT 1 FROM canonical) OR (NOT $6::boolean AND EXISTS(SELECT 1 FROM proposal_votes WHERE voter=ANY($1) AND lower(voter_role)='drep' AND lower(vote) IN ('yes','no','abstain')))) AS has_activity,
      (SELECT COUNT(DISTINCT proposal_id)::text FROM proposal_votes WHERE NOT $6::boolean AND voter=ANY($1) AND lower(voter_role)='drep' AND block_time IS NULL) AS unplaced_vote_count,
      (SELECT COUNT(*)::text FROM filtered) AS matching_count,
      COALESCE((SELECT JSON_AGG(c ORDER BY epoch DESC) FROM (SELECT epoch,COUNT(*)::integer AS count FROM filtered GROUP BY epoch) c),'[]') AS counts`,
    parameters,
  );
  const registrationEpoch = automatic ? null : record.registration_epoch;
  const recordStart = automatic
    ? record.first_join_epoch
    : (registrationEpoch ?? record.first_epoch);
  const start = Math.min(current, recordStart ?? record.first_epoch ?? current);
  const direction = options.loadDirection ?? 'older';
  const minimum = Math.max(
    1,
    Math.min(
      TIMELINE_MAX_MIN_ITEMS,
      options.minItems ?? TIMELINE_DEFAULT_MIN_ITEMS,
    ),
  );
  const range = selectTimelineEpochs(
    record.counts,
    start,
    current,
    cursor,
    direction,
    minimum,
  );
  // Figures are delivered by their own API, never on the list critical path.
  const [[snapshot], chainEpoch] = await Promise.all([
    db.query<
      {
        entries: { entry: DRepTimelineEntry }[];
        stake_complete: boolean;
        coverage_rows: TimelineSourceCoverage[];
        coverage_registration_epoch: number | null;
        coverage_first_join_epoch: number | null;
      }[]
    >(
      `${timelineRecordSql()}
    SELECT COALESCE((SELECT JSON_AGG(JSON_BUILD_OBJECT('entry',entry) ORDER BY timestamp DESC,id DESC)
      FROM filtered WHERE epoch BETWEEN $8::integer AND $9::integer),'[]') AS entries,
      (${STAKE_CHANGE_COVERAGE_SQL}) AS stake_complete,
      ${FIRST_REGISTRATION_EPOCH_SQL} AS coverage_registration_epoch,
      ${FIRST_DELEGATION_EPOCH_SQL} AS coverage_first_join_epoch,
      COALESCE((SELECT jsonb_agg(c) FROM (SELECT source,state,range_basis,from_epoch,through_epoch,through_slot::text AS through_slot,through_hash,successful_at
        FROM timeline_source_coverage WHERE network=$10::text AND drep_id=ANY($1::text[])) c),'[]'::jsonb) AS coverage_rows`,
      [...parameters, range.start, range.end, timelineCoverageNetwork()],
    ),
    observedGatewayEpoch ??
      getVoteFreshness(db, chain).then((freshness) => freshness.chainEpoch),
  ]);
  const entries = snapshot.entries;
  const tallies = await loadGovernanceTallies(
    db,
    chain,
    entries
      .map(({ entry }) => entry.action?.id)
      .filter((id): id is string => id !== undefined),
  );
  for (const { entry } of entries) {
    const tally = entry.action && tallies.get(entry.action.id);
    if (tally) Object.assign(entry, tally);
  }
  const epochs = groupTimelineEntries(
    entries.map((row) => row.entry),
    range.start,
    range.end,
    anchorMs,
  );
  const evidence = snapshot.coverage_rows ?? [];
  const coverage = aggregateTimelineCoverage(
    evidence,
    automatic
      ? (snapshot.coverage_first_join_epoch ?? null)
      : (snapshot.coverage_registration_epoch ?? null),
    chainEpoch,
    automatic,
  );
  return {
    updatedAt: coverage.updatedAt,
    epoch: coverage.throughEpoch,
    coverage,
    chainEpoch,
    freshnessReason:
      coverage.updatedAt === null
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
    hasActivity: record.has_activity,
    matchingEventCount: Number(record.matching_count),
    figuresRevision: record.figures_revision,
    nextCursor: range.start > start ? String(range.start - 1) : null,
    prevCursor: range.end < current ? String(range.end + 1) : null,
    appliedStartTime: anchorMs + range.start * ACTIVITY_EPOCH_DURATION_MS,
    appliedEndTime: anchorMs + (range.end + 1) * ACTIVITY_EPOCH_DURATION_MS,
    entries: [] as DRepTimelineEntry[],
    completeness: {
      stakeChanges: snapshot.stake_complete
        ? ('available' as const)
        : ('unavailable' as const),
      unplacedVoteCount: Number(record.unplaced_vote_count),
    },
  };
}
