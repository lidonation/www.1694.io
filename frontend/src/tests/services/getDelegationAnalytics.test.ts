import { expect, test, vi } from 'vitest';
import axiosInstance from '@/services/axiosInstance';
import { getDelegationAnalytics } from '@/services/requests/getDelegationAnalytics';
import { delegationAnalyticsResponse } from '@/components/analytics/delegationAnalytics.types';
import fixture from '../../../cypress/fixtures/delegation-analytics.json';
vi.mock('@/services/axiosInstance', () => ({ default: { get: vi.fn() } }));
test('one period read forwards abort signal and validates the response', async () => {
  const signal = new AbortController().signal;
  vi.mocked(axiosInstance.get).mockResolvedValue({ data: fixture });
  expect(await getDelegationAnalytics({ from: 599, to: 671 }, signal)).toEqual(
    fixture,
  );
  expect(axiosInstance.get).toHaveBeenLastCalledWith('analytics/delegation', {
    params: { from: 599, to: 671 },
    signal,
  });
});
test('rejects mismatched periods, invalid money, duplicate epochs and inconsistent staked totals', async () => {
  vi.mocked(axiosInstance.get).mockResolvedValue({ data: fixture });
  await expect(getDelegationAnalytics({ from: 600, to: 671 })).rejects.toThrow(
    'period',
  );
  for (const change of [
    (r: typeof fixture) => {
      r.stakedAda.points[0].total = '1';
    },
    (r: typeof fixture) => {
      r.stakedAda.points[0].total = 'not-money';
    },
    (r: typeof fixture) => {
      r.changes.points[0].first.lovelace = '-1';
    },
    (r: typeof fixture) => {
      r.delegators.points.push(r.delegators.points[0]);
    },
    (r: typeof fixture) => {
      r.sizeBands[1].id = r.sizeBands[0].id;
    },
  ]) {
    const r = structuredClone(fixture);
    change(r);
    expect(delegationAnalyticsResponse.safeParse(r).success).toBe(false);
  }
});
