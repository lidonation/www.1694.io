import type { GovernanceActionFreshness } from './governance-action-record.types';

export function isoDate(raw: Date | string | null): string | null {
  if (raw === null) return null;
  const time = new Date(raw).getTime();
  return Number.isFinite(time) ? new Date(time).toISOString() : null;
}

export function actionFreshness(
  {
    updated_at,
    epoch,
  }: { updated_at: Date | string | null; epoch: number | null },
  chainEpoch: number | null,
): GovernanceActionFreshness {
  const updatedAt = isoDate(updated_at);
  return {
    updatedAt,
    epoch,
    chainEpoch,
    stale:
      updatedAt !== null &&
      epoch !== null &&
      chainEpoch !== null &&
      chainEpoch >= epoch
        ? chainEpoch - epoch > 2
        : null,
  };
}
