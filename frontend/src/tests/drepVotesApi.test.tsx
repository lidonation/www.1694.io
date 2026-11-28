import { describe, expect, it, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
vi.mock('@/services/axiosInstance', () => ({
  default: {
    get: vi.fn().mockResolvedValue({ data: { data: [], totalItems: 0 } }),
  },
}));
vi.mock('@tanstack/react-query', () => ({
  useQuery: vi.fn(() => ({ data: undefined, isLoading: false })),
}));
import axiosInstance from '@/services/axiosInstance';
import { useQuery } from '@tanstack/react-query';
import { getDRepGovActionsVotes } from '@/services/requests/getDRepGovActionsVotes';
import { useGetDRepGovActionsVotesQuery } from '@/hooks/useGetDRepGovActionsVotesQuery';

describe('DRep vote API client', () => {
  it('requests five rows by default and forwards combinable filter parameters', async () => {
    await getDRepGovActionsVotes('drep');
    expect(axiosInstance.get).toHaveBeenLastCalledWith(
      '/dreps/drep/gov-actions-votes',
      { params: { page: 1, perPage: 5 } },
    );
    await getDRepGovActionsVotes('drep', 2, 5, {
      vote: 'did_not_vote',
      actionType: 'info_action',
      status: 'voting_open',
    });
    expect(axiosInstance.get).toHaveBeenLastCalledWith(
      '/dreps/drep/gov-actions-votes',
      {
        params: {
          page: 2,
          perPage: 5,
          vote: 'did_not_vote',
          actionType: 'info_action',
          status: 'voting_open',
        },
      },
    );
  });
  it('isolates cached pages, page sizes and filters', () => {
    renderHook(() => useGetDRepGovActionsVotesQuery('', 1, 5, { vote: 'yes' }));
    const first = vi.mocked(useQuery).mock.calls.at(-1)![0].queryKey;
    renderHook(() => useGetDRepGovActionsVotesQuery('', 1, 10, { vote: 'no' }));
    const second = vi.mocked(useQuery).mock.calls.at(-1)![0].queryKey;
    expect(first).not.toEqual(second);
    expect(first).toEqual(expect.arrayContaining([5, { vote: 'yes' }]));
  });
});
