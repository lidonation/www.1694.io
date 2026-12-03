import { epochBoundary, analyticsCalendar } from '@/lib/analyticsEpochs';
import { lovelaceAdaValue } from '@/lib/valueFormatters';
import type { ChartRow } from '@/components/charts/chart.types';
import type { TreasuryAnalytics, TreasuryLimitData } from './treasury.types';

const ZERO = BigInt(0);
const RATIO_SCALE = BigInt(1_000_000);

/** Exact lovelace, or null when the API value is missing or not an integer string. */
export function toLovelace(value: string | null | undefined): bigint | null {
  return value !== null && value !== undefined && /^-?\d+$/.test(value)
    ? BigInt(value)
    : null;
}

/** Exact sum of lovelace strings; one missing or malformed value makes it unavailable. */
export function lovelaceTotal(
  values: readonly (string | null | undefined)[],
): string | null {
  let sum = ZERO;
  for (const value of values) {
    const amount = toLovelace(value);
    if (amount === null) return null;
    sum += amount;
  }
  return String(sum);
}

/** part / whole as a Number in [0, ∞), computed in BigInt to keep exact ada. */
export function lovelaceRatio(
  part: string | null | undefined,
  whole: string | null | undefined,
): number | null {
  const numerator = toLovelace(part);
  const denominator = toLovelace(whole);
  if (numerator === null || denominator === null || denominator <= ZERO)
    return null;
  return Number((numerator * RATIO_SCALE) / denominator) / Number(RATIO_SCALE);
}

export function treasuryFigures(data: TreasuryAnalytics) {
  const pots = data.pots.status === 'unavailable' ? [] : (data.pots.data ?? []);
  const first = pots.find((p) => p.epoch === data.period.from);
  const last = pots.find((p) => p.epoch === data.period.to);
  const firstBalance = toLovelace(first?.balance);
  const lastBalance = toLovelace(last?.balance);
  return {
    balance: lastBalance === null ? null : String(lastBalance),
    change:
      firstBalance === null || lastBalance === null
        ? null
        : String(lastBalance - firstBalance),
    withdrawn:
      data.withdrawals.status === 'complete'
        ? (data.withdrawals.data?.period.amount ?? null)
        : null,
    count:
      data.withdrawals.status === 'complete'
        ? (data.withdrawals.data?.period.count ?? null)
        : null,
    donated:
      data.donations.status === 'complete'
        ? lovelaceTotal(
            (data.donations.data?.series ?? []).map((p) => p.amount),
          )
        : null,
  };
}

export function treasuryRows<T extends { epoch: number }>(
  points: readonly T[],
  network: TreasuryAnalytics['network'],
  keys: readonly (keyof T & string)[],
): ChartRow[] {
  return points.map((point) => ({
    id: String(point.epoch),
    epoch: point.epoch,
    ended: epochBoundary(
      point.epoch + 1,
      analyticsCalendar[network],
    ).toISOString(),
    values: Object.fromEntries(
      keys.map((key) => [key, lovelaceAdaValue(point[key] as string | null)]),
    ),
  }));
}

const clamp = (value: number) => Math.max(0, Math.min(1, value));

export function limitProgress(data: TreasuryLimitData) {
  const ratio = lovelaceRatio(data.withdrawn, data.amount);
  const span = Math.max(0, data.lastEpoch - data.firstEpoch);
  const passed = Math.max(
    0,
    Math.min(data.lastEpoch, data.throughEpoch) - data.firstEpoch,
  );
  return {
    withdrawn: ratio === null ? null : clamp(ratio),
    // A single-epoch limit has nothing left to pass once its epoch is reached.
    epochs: span === 0 ? 1 : clamp(passed / span),
    passed,
    span,
  };
}
