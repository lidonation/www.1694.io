import { expect, test, vi } from 'vitest';
import { getHomeActivity } from '@/services/requests/getHomeActivity';
import { HOME_DELEGATION_MIN_ADA } from '../../../../backend/src/activity/activity.types';
const { get } = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock('@/services/axiosInstance', () => ({ default: { get } }));
test('requests seven rows with the canonical Home floor, without client filtering or grouping', async () => {
  const page = { items: [{ id: '7', kind: 'note' }] };
  get.mockResolvedValue({ data: page });
  expect(await getHomeActivity()).toEqual(page);
  expect(get).toHaveBeenCalledWith('misc/activity', {
    params: { limit: 7, minDelegationAda: HOME_DELEGATION_MIN_ADA },
  });
});
