export const DREP_VOTE_FILTERS = [
  'yes',
  'no',
  'abstain',
  'did_not_vote',
] as const;
export type DRepVoteFilter = (typeof DREP_VOTE_FILTERS)[number];
export const GOVERNANCE_ACTION_STATUSES = [
  'voting_open',
  'ratified',
  'enacted',
  'expired',
  'dropped',
  'unknown',
] as const;
export type GovernanceActionStatus =
  (typeof GOVERNANCE_ACTION_STATUSES)[number];
export const GOVERNANCE_ACTION_TYPES = [
  'hard_fork_initiation',
  'new_committee',
  'new_constitution',
  'info_action',
  'no_confidence',
  'parameter_change',
  'treasury_withdrawals',
] as const;
export type GovernanceActionType = (typeof GOVERNANCE_ACTION_TYPES)[number];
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
