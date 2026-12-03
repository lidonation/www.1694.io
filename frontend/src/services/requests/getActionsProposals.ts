import axiosInstance from '../axiosInstance';
import {
  cycleProposalListSchema,
  type CycleProposalList,
} from '@/lib/cycleProposalList';

export type ProposalListQuery = Record<string, string>;
export type {
  CycleProposal,
  CycleProposalList,
  ProposalFigure,
  ProposalCardContext,
  CardPoll,
} from '@/lib/cycleProposalList';
export const getActionsProposals = async (
  query: ProposalListQuery = {},
  signal?: AbortSignal,
): Promise<CycleProposalList> => {
  const response = await axiosInstance.get('/actions-proposals', {
    params: query,
    ...(signal ? { signal } : {}),
  });
  return cycleProposalListSchema.parse(response.data);
};
