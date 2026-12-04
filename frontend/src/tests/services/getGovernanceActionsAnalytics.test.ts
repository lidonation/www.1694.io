import { expect, test, vi } from 'vitest';
import { getGovernanceActionsAnalytics } from '@/services/requests/getGovernanceActionsAnalytics';
import fixture from '../../../cypress/fixtures/governance-actions-analytics.json';
const { get } = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock('@/services/axiosInstance', () => ({ default: { get } }));
vi.mock('@/constants/urls', () => ({ CONFIGURED_NETWORK: 'mainnet' }));
test('reads one validated response, forwards cancellation, and checks period and network', async () => {
  get.mockResolvedValue({ data: fixture });
  const signal = new AbortController().signal;
  expect(
    (await getGovernanceActionsAnalytics({ from: 599, to: 700 }, signal)).period
      .to,
  ).toBe(671);
  expect(get).toHaveBeenCalledWith('analytics/governance-actions', {
    params: { from: 599, to: 700 },
    signal,
  });
  expect(
    (await getGovernanceActionsAnalytics(null)).actions.data.keyFigures
      .submittedInPeriod,
  ).toBe(6);
  for (const patch of [
    { network: 'preview' },
    { period: { ...fixture.period, from: 600 } },
  ]) {
    get.mockResolvedValue({ data: { ...fixture, ...patch } });
    await expect(
      getGovernanceActionsAnalytics({ from: 599, to: 671 }),
    ).rejects.toThrow();
  }
});
test('rejects invalid counts, outcome totals and unavailable parts with fabricated data', async () => {
  for (const change of [
    (f: typeof fixture) => {
      f.actions.data.submitted[0].types.pop();
    },
    (f: typeof fixture) => {
      f.actions.data.outcomes[0].submitted++;
    },
    (f: typeof fixture) => {
      f.actions.data.inVoting[0].count = -1;
    },
    (f: typeof fixture) => {
      f.depositsLocked.status = 'unavailable';
    },
  ]) {
    const f = structuredClone(fixture);
    change(f);
    get.mockResolvedValue({ data: f });
    await expect(getGovernanceActionsAnalytics(null)).rejects.toThrow();
  }
});
