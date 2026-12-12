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
import {
  locateDRepGovAction,
  getDRepGovActionsVotes,
} from '@/services/requests/getDRepGovActionsVotes';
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
  it('loads one atomic unfiltered target page, forwarding cancellation', async () => {
    const target = {
      actionId: 'gov_action1target',
      found: true,
      currentPage: 3,
      itemsPerPage: 5,
      page: {
        data: [{ gov_action_proposal_id: 'gov_action1target' }],
        currentPage: 3,
      },
    };
    vi.mocked(axiosInstance.get).mockResolvedValueOnce({ data: target });
    const controller = new AbortController();
    const result = await locateDRepGovAction(
      'drep/path',
      'gov_action1target',
      controller.signal,
    );
    expect(result).toBe(target);
    expect(axiosInstance.get).toHaveBeenLastCalledWith(
      '/dreps/drep%2Fpath/gov-actions-votes/locate',
      { params: { actionId: 'gov_action1target' }, signal: controller.signal },
    );
  });
  it('distinguishes successful absence from retryable lookup failure', async () => {
    const absent = {
      actionId: 'gov_action1target',
      found: false,
      currentPage: null,
      itemsPerPage: 5,
      page: null,
    };
    vi.mocked(axiosInstance.get).mockResolvedValueOnce({ data: absent });
    expect(await locateDRepGovAction('drep', 'gov_action1target')).toBe(absent);
    const failure = new Error('503');
    vi.mocked(axiosInstance.get).mockRejectedValueOnce(failure);
    await expect(locateDRepGovAction('drep', 'gov_action1target')).rejects.toBe(
      failure,
    );
  });
});
