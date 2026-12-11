/** Votes-tab page size, shared by the list default and the locator page. */
export const DREP_VOTES_PAGE_SIZE = 5;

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

/** The located rows are returned atomically with their page number. */
export type DRepVoteLocation<Page> =
  | {
      actionId: string;
      found: true;
      currentPage: number;
      itemsPerPage: typeof DREP_VOTES_PAGE_SIZE;
      page: Page;
    }
  | {
      actionId: string;
      found: false;
      history?: 'verified' | 'unverified';
      currentPage: null;
      itemsPerPage: typeof DREP_VOTES_PAGE_SIZE;
      page: null;
    };
