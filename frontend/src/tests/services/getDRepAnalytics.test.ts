import { expect, test, vi } from 'vitest';
import { getDRepAnalytics } from '@/services/requests/getDRepAnalytics';
import fixture from '../../../cypress/fixtures/drep-analytics.json';
const { get } = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock('@/services/axiosInstance', () => ({ default: { get } }));
test('validates the period and response and propagates aborts', async () => {
  get.mockResolvedValue({ data: fixture });
  const controller = new AbortController();
  expect(
    (await getDRepAnalytics({ from: 599, to: 671 }, controller.signal))
      .chainEpoch,
  ).toBe(671);
  expect(get).toHaveBeenCalledWith('analytics/dreps', {
    params: { from: 599, to: 671 },
    signal: controller.signal,
  });
  get.mockResolvedValue({
    data: { ...fixture, period: { from: 600, to: 671 } },
  });
  await expect(getDRepAnalytics({ from: 599, to: 671 })).rejects.toThrow(
    'period',
  );
  get.mockResolvedValue({
    data: {
      ...fixture,
      concentration: {
        ...fixture.concentration,
        points: [{ epoch: 671, top10: 101 }],
      },
    },
  });
  await expect(getDRepAnalytics({ from: 599, to: 671 })).rejects.toThrow();
});

test('supports a default read without metrics and accepts a future end clamped by the API', async () => {
  get.mockResolvedValue({ data: fixture });
  expect((await getDRepAnalytics(null)).period).toEqual({ from: 599, to: 671 });
  expect((await getDRepAnalytics({ from: 599, to: 700 })).period.to).toBe(671);
});
