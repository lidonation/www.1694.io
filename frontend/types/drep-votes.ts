import type { GovernanceTally } from './governance-tally';

/** Votes-tab page size, shared by the list default and the locator page. */
export const DREP_VOTES_PAGE_SIZE = 5;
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

export interface DRepGovActionVote extends GovernanceTally {
  tx_hash: string;
  proposal_tx_hash: string;
  gov_action_proposal_index: number;
  proposal_id: string;
  gov_action_proposal_id: string;
  gov_action_hash: string | null;
  vote_tx_hash: string | null;
  vote: 'Yes' | 'No' | 'Abstain' | 'Did not vote';
  time_voted: string | null;
  epoch_no: number | null;
  rationale: VoteAnchor | null;
  type: GovernanceActionType | null;
  governance_type: GovernanceActionType | null;
  description: { tag: GovernanceActionType | null };
  status: GovernanceActionStatus;
  expiration_epoch: number | null;
  ratified_epoch: number | null;
  enacted_epoch: number | null;
  dropped_epoch: number | null;
  expired_epoch: number | null;
  proposal: {
    title: string | null;
    abstract: string | null;
    rationale: string | null;
    type: GovernanceActionType | null;
    anchorHash: string | null;
    txHash: string;
  };
}
export interface DRepGovActionsVotes {
  data: DRepGovActionVote[];
  totalItems: number;
  currentPage: number;
  itemsPerPage: number;
  totalPages: number;
  totals: DRepVotingRecordTotals | null;
  history?: 'verified' | 'unverified';
  totalsReason: 'registration_unavailable' | 'no_closed_actions' | null;
  updatedAt: string | null;
  epoch: number | null;
  chainEpoch: number | null;
}

/** Use the atomic page directly; a second list fetch may observe a new order. */
export type DRepVoteLocation =
  | {
      actionId: string;
      found: true;
      currentPage: number;
      itemsPerPage: typeof DREP_VOTES_PAGE_SIZE;
      page: DRepGovActionsVotes;
    }
  | {
      actionId: string;
      found: false;
      history?: 'verified' | 'unverified';
      currentPage: null;
      itemsPerPage: typeof DREP_VOTES_PAGE_SIZE;
      page: null;
    };
