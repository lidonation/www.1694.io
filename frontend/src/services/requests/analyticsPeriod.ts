import type { AnalyticsPeriod } from '@/components/analytics/analytics.types';

/** Rejects a response whose period is not the requested one, after the API clamps a future end to the chain epoch. */
export function assertRequestedPeriod(
  requested: AnalyticsPeriod | null,
  served: { period: AnalyticsPeriod; chainEpoch?: number | null },
  label: string,
) {
  if (
    requested &&
    (served.period.from !== requested.from ||
      served.period.to !==
        Math.min(requested.to, served.chainEpoch ?? served.period.to))
  )
    throw new Error(`${label} analytics period does not match the request`);
}
