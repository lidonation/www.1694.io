import {
  DREP_VOTES_PAGE_SIZE,
  type DRepGovActionsVotes,
  type DRepVotesFilters,
  type DRepVoteLocation,
} from '../../../types/drep-votes';
import axiosInstance from '../axiosInstance';

export const getDRepGovActionsVotes = async (
  voterId: string,
  page = 1,
  perPage = DREP_VOTES_PAGE_SIZE,
  filters: DRepVotesFilters = {},
  signal?: AbortSignal,
): Promise<DRepGovActionsVotes> => {
  const response = await axiosInstance.get<DRepGovActionsVotes>(
    `/dreps/${encodeURIComponent(voterId)}/gov-actions-votes`,
    { params: { page, perPage, ...filters }, signal },
  );
  return response.data;
};

/** #331 target navigation uses this page, not a separate list request. */
export const locateDRepGovAction = async (
  voterId: string,
  actionId: string,
  signal?: AbortSignal,
): Promise<DRepVoteLocation> => {
  const response = await axiosInstance.get<DRepVoteLocation>(
    `/dreps/${encodeURIComponent(voterId)}/gov-actions-votes/locate`,
    { params: { actionId }, signal },
  );
  return response.data;
};
