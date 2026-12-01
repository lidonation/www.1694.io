import type { DRepGovActionsVotes } from '../../types/drep-votes';

const DAY_MS = 24 * 60 * 60 * 1000;
// A sync that just finished can be a little ahead of a slow client clock;
// only provenance further in the future than this is treated as unknown.
const CLOCK_SKEW_MS = 5 * 60 * 1000;

const epochOf = (value: number | null) =>
  Number.isInteger(value) && value! >= 0 ? value : null;

export function votesFreshness(
  data:
    Pick<DRepGovActionsVotes, 'updatedAt' | 'epoch' | 'chainEpoch'> | undefined,
  now: number,
): 'stale' | 'unknown' | 'current' {
  if (!data) return 'unknown';
  const updated = data.updatedAt ? Date.parse(data.updatedAt) : NaN;
  const knownTime = Number.isFinite(updated) && updated <= now + CLOCK_SKEW_MS;
  const epoch = epochOf(data.epoch);
  const chainEpoch = epochOf(data.chainEpoch);
  const knownEpochs =
    epoch !== null && chainEpoch !== null && chainEpoch >= epoch;
  if (
    (knownTime && now - updated > DAY_MS) ||
    (knownEpochs && chainEpoch - epoch >= 2)
  )
    return 'stale';
  return knownTime && knownEpochs ? 'current' : 'unknown';
}
