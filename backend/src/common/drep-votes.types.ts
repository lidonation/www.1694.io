export type DRepVoteFilter = 'yes' | 'no' | 'abstain' | 'did_not_vote';
export type GovernanceActionStatus =
  'voting_open' | 'ratified' | 'enacted' | 'expired' | 'dropped' | 'unknown';
export type GovernanceActionType =
  | 'hard_fork_initiation'
  | 'new_committee'
  | 'new_constitution'
  | 'info_action'
  | 'no_confidence'
  | 'parameter_change'
  | 'treasury_withdrawals';
export interface DRepVotesFilters {
  vote?: DRepVoteFilter;
  actionType?: GovernanceActionType;
  status?: GovernanceActionStatus;
}
export interface DRepVotingRecordTotals {
  yes: number;
  no: number;
  abstain: number;
  didNotVote: number;
  votes: number;
  actions: number;
}
export interface VoteAnchor {
  url: string;
  hash: string;
}
