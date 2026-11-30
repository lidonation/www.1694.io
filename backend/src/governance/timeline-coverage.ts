import {
  TIMELINE_COVERAGE_SOURCES,
  type TimelineCoverage,
  type TimelineSourceCoverage,
} from '../common/timeline-coverage.contract';

/** Coverage receipts are keyed by network; anything but an exact supported value reads none. */
export function timelineCoverageNetwork(
  value = process.env.CARDANO_NETWORK,
): 'mainnet' | 'preview' | null {
  return value === 'mainnet' || value === 'preview' ? value : null;
}

/** No source identities, note counts, failure reasons or audience-dependent state leave here. */
export function aggregateTimelineCoverage(
  rows: TimelineSourceCoverage[],
  fromEpoch: number | null,
  chainEpoch: number | null,
  automatic: boolean,
  now = Date.now(),
): TimelineCoverage {
  const unknown: TimelineCoverage = {
    state: 'unknown',
    fromEpoch,
    throughEpoch: null,
    updatedAt: null,
    stale: null,
  };
  if (
    fromEpoch === null ||
    new Set(rows.map((row) => row.source)).size !== rows.length ||
    rows.some((row) => chainEpoch !== null && row.through_epoch > chainEpoch)
  )
    return unknown;
  const required = automatic
    ? ['delegation', 'undelegation', 'stake_changes']
    : TIMELINE_COVERAGE_SOURCES;
  const sources = required.map((source) =>
    rows.find((row) => row.source === source),
  );
  if (sources.some((row) => !row)) return unknown;
  if (
    sources.some(
      (row) =>
        row.state !== 'verified' ||
        row.from_epoch > fromEpoch ||
        row.range_basis !==
          (automatic ? 'earliest_delegation' : 'first_registration'),
    )
  )
    return { ...unknown, state: 'incomplete' };
  const hashes = new Map<string, string>();
  for (const row of sources) {
    const hash = hashes.get(row.through_slot);
    if (hash && hash !== row.through_hash) return unknown;
    hashes.set(row.through_slot, row.through_hash);
  }
  const times = sources.map((row) => new Date(row.successful_at).getTime());
  if (times.some((time) => !Number.isFinite(time) || time > now))
    return unknown;
  const epoch = Math.min(...sources.map((row) => row.through_epoch));
  if (!Number.isSafeInteger(epoch) || epoch < fromEpoch) return unknown;
  const updated = Math.min(...times);
  return {
    state: 'complete',
    fromEpoch,
    throughEpoch: epoch,
    updatedAt: new Date(updated).toISOString(),
    stale:
      now - updated > 24 * 60 * 60 * 1000 ||
      (chainEpoch !== null && chainEpoch - epoch >= 2),
  };
}
