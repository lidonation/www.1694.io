import type { BodyTally } from '../../types/governance-tally';

/**
 * The threshold to show for a tally row: the exact ledger value when known,
 * else the backend's hardcoded fallback (Conway genesis values). The backend
 * threshold service fills `fallbackThreshold` for every row that has a
 * threshold at all, so this is null only for info actions, DReps in
 * bootstrap and a no-confidence committee. Never use it for pass/fail.
 */
export function displayThreshold(
  row: Pick<BodyTally, 'threshold' | 'fallbackThreshold'> | null | undefined,
): number | null {
  return row?.threshold ?? row?.fallbackThreshold ?? null;
}
