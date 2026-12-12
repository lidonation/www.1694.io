export const METRICS_STALE_AFTER_MS = 24 * 60 * 60 * 1000;
export const METRICS_STALE_EPOCH_LAG = 2;

type Provenance = {
  updatedAt?: string | null;
  epoch?: number | null;
  chainEpoch?: number | null;
  gatewayStale?: boolean;
};

export function isMetricsStale(data: Provenance | undefined, now: number) {
  if (data?.gatewayStale) return true;
  if (
    !data?.updatedAt ||
    typeof data.epoch !== 'number' ||
    typeof data.chainEpoch !== 'number'
  )
    return true;
  const updatedAt = Date.parse(data.updatedAt);
  if (
    !Number.isFinite(updatedAt) ||
    updatedAt > now ||
    !Number.isInteger(data.epoch) ||
    !Number.isInteger(data.chainEpoch) ||
    data.epoch < 0 ||
    data.chainEpoch < data.epoch
  )
    return true;
  return (
    now - updatedAt > METRICS_STALE_AFTER_MS ||
    data.chainEpoch - data.epoch >= METRICS_STALE_EPOCH_LAG
  );
}
