import { expect, test, vi } from 'vitest';
import { getVotingBodiesAnalytics } from '@/services/requests/getVotingBodiesAnalytics';
import fixture from '../../../cypress/fixtures/voting-bodies-analytics.json';
const { get } = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock('@/services/axiosInstance', () => ({ default: { get } }));
test('validates period, clamps the end and passes cancellation', async () => {
  get.mockResolvedValue({ data: fixture });
  const controller = new AbortController();
  expect(
    (await getVotingBodiesAnalytics({ from: 599, to: 700 }, controller.signal))
      .period.to,
  ).toBe(671);
  expect(get).toHaveBeenCalledWith('analytics/voting-bodies', {
    params: { from: 599, to: 700 },
    signal: controller.signal,
  });
  await expect(
    getVotingBodiesAnalytics({ from: 600, to: 671 }),
  ).rejects.toThrow('period');
  expect((await getVotingBodiesAnalytics(null)).chainEpoch).toBe(671);
});
test('rejects invalid percentages and duplicate rows', async () => {
  const data = structuredClone(fixture);
  data.turnout.points[0].turnout = 101;
  get.mockResolvedValue({ data });
  await expect(getVotingBodiesAnalytics(null)).rejects.toThrow();
  data.turnout.points[0].turnout = 50;
  data.turnout.points.push(data.turnout.points[0]);
  await expect(getVotingBodiesAnalytics(null)).rejects.toThrow();
});

test('accepts gateway percentage thresholds for votes and committee seats', async () => {
  get.mockResolvedValue({ data: fixture });
  const data = await getVotingBodiesAnalytics(null);
  expect(data.turnout.points[0].threshold).toBe(67);
  expect(data.committee.points[0].threshold).toBe((2 / 3) * 100);
});
