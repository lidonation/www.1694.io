'use client';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import axios from '@/services/axiosInstance';
import { budgetBallotVotersSchema } from '@/lib/ekklesiaResults';

export const BUDGET_VOTERS_PAGE_SIZE = 10;

export const budgetBallotVotersQuery = (proposalId: string, page: number) => ({
  queryKey: ['budgetBallotVoters', proposalId, page],
  queryFn: async ({ signal }: { signal: AbortSignal }) =>
    budgetBallotVotersSchema.parse(
      (
        await axios.get(
          `/actions-proposals/${encodeURIComponent(proposalId)}/budget-ballot-voters`,
          { params: { page, pageSize: BUDGET_VOTERS_PAGE_SIZE }, signal },
        )
      ).data,
    ),
});

/** One page of an Ekklesia proposal's DRep voters, highest power first. */
export function useBudgetBallotVoters(proposalId: string, page: number) {
  return useQuery({
    ...budgetBallotVotersQuery(proposalId, page),
    placeholderData: keepPreviousData,
  });
}
