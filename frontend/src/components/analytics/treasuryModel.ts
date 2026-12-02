import { epochBoundary, analyticsCalendar } from '@/lib/analyticsEpochs';
import { lovelaceAdaValue } from '@/lib/valueFormatters';
import type { ChartRow } from '@/components/charts/chart.types';
import type { TreasuryAnalytics, TreasuryLimitData } from './treasury.types';

export function treasuryFigures(data: TreasuryAnalytics) {
  const pots = data.pots.status === 'unavailable' ? [] : (data.pots.data ?? []);
  const first = pots.find((p) => p.epoch === data.period.from);
  const last = pots.find((p) => p.epoch === data.period.to);
  return {
    balance: last?.balance ?? null,
    change:
      first && last
        ? String(BigInt(last.balance) - BigInt(first.balance))
        : null,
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
        ? String(
            (data.donations.data?.series ?? []).reduce(
              (total, p) => total + BigInt(p.amount),
              BigInt(0),
            ),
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

export function limitProgress(data: TreasuryLimitData) {
  const ratio =
    data.withdrawn === null || BigInt(data.amount) <= BigInt(0)
      ? null
      : Number(
          (BigInt(data.withdrawn) * BigInt(1_000_000)) / BigInt(data.amount),
        ) / 1_000_000;
  return {
    withdrawn: ratio === null ? null : Math.max(0, Math.min(1, ratio)),
    epochs: Math.max(
      0,
      Math.min(
        1,
        (data.throughEpoch - data.firstEpoch) /
          (data.lastEpoch - data.firstEpoch),
      ),
    ),
  };
}
