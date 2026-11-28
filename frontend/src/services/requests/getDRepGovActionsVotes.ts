import type {
  DRepGovActionsVotes,
  DRepVotesFilters,
} from '../../../types/drep-votes';
import axiosInstance from '../axiosInstance';

export const getDRepGovActionsVotes = async (
  voterId: string,
  page = 1,
  perPage = 5,
  filters: DRepVotesFilters = {},
): Promise<DRepGovActionsVotes> => {
  const response = await axiosInstance.get<DRepGovActionsVotes>(
    `/dreps/${encodeURIComponent(voterId)}/gov-actions-votes`,
    { params: { page, perPage, ...filters } },
  );
  return response.data;
};
