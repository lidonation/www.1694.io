import { beforeEach, expect, test, vi } from 'vitest';
import { getDRepsTotal } from '@/services/requests/getDreps';

const get = vi.hoisted(() => vi.fn());
vi.mock('@/services/axiosInstance', () => ({ default: { get } }));

beforeEach(() => get.mockReset());

test('asks the list endpoint for one row with the search and filters and returns its total', async () => {
  get.mockResolvedValue({ data: { data: [{}], totalItems: 37 } });
  await expect(
    getDRepsTotal({
      query: 'Ada',
      onChainStatus: 'inactive',
      campaignStatus: undefined,
      type: undefined,
      includeRetired: 'true',
    }),
  ).resolves.toBe(37);
  expect(get).toHaveBeenCalledWith('/dreps', {
    params: {
      s: 'Ada',
      perPage: 1,
      onChainStatus: 'inactive',
      campaignStatus: undefined,
      type: undefined,
      includeRetired: 'true',
    },
  });
});

test.each([undefined, {}, { totalItems: '37' }, { totalItems: -1 }])(
  'rejects a response without a usable total: %o',
  async (data) => {
    get.mockResolvedValue({ data });
    await expect(
      getDRepsTotal({
        query: '',
        onChainStatus: undefined,
        campaignStatus: undefined,
        type: undefined,
        includeRetired: undefined,
      }),
    ).rejects.toThrow('no total');
  },
);
