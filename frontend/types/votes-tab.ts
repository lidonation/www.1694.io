import type {
  DRepGovActionsVotes,
  DRepVoteLocation,
  DRepVotesFilters,
} from './drep-votes';

export interface VotesState {
  page: number;
  filters: DRepVotesFilters;
  action?: string;
}
export interface VotesOpening {
  request: string;
  failed?: boolean;
  page?: DRepGovActionsVotes;
  location?: DRepVoteLocation;
  rationales: Record<string, unknown>;
}
