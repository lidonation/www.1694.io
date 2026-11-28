import { beforeEach, expect, test, vi } from 'vitest';
import { getDReps } from '@/services/requests/getDreps';
const get = vi.hoisted(() => vi.fn());
vi.mock('@/services/axiosInstance', () => ({ default: { get } }));
beforeEach(() => vi.resetAllMocks());
const empty = { data: [], totalItems: 0, currentPage: 1, totalPages: 0 };
test('valid empty success remains a completed empty list', async () => {
  get.mockResolvedValue({ data: empty });
  expect(await getDReps('ada', 1)).toEqual(empty);
});
test.each([
  {},
  { error: 'unavailable' },
  { ...empty, data: null },
  { ...empty, totalItems: -1 },
])('malformed success is unavailable, not an empty list: %o', async (body) => {
  get.mockResolvedValue({ data: body });
  await expect(getDReps()).rejects.toThrow();
});
test('upstream errors remain errors', async () => {
  get.mockRejectedValue(new Error('503'));
  await expect(getDReps()).rejects.toThrow('503');
});
