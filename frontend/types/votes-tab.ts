import type {
  DRepGovActionsVotes,
  DRepVoteLocation,
  DRepVotesFilters,
} from './drep-votes';

/** On-chain action votes, off-chain Ekklesia ballots, or both when absent. */
export type VotesSource = 'onchain' | 'offchain';
export interface VotesState {
  page: number;
  filters: DRepVotesFilters;
  source?: VotesSource;
  action?: string;
}
export interface VotesOpening {
  request: string;
  failed?: boolean;
  page?: DRepGovActionsVotes;
  location?: DRepVoteLocation;
  rationales: Record<string, unknown>;
}
