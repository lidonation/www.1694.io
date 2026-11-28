import type { GovernanceTally } from './governance-tally';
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
  drep_yes_count: number;
  drep_no_count: number;
  drep_abstain_count: number;
  drep_yes_stake: number | null;
  drep_no_stake: number | null;
  drep_abstain_stake: number | null;
  drep_total_active_stake: number | null;
  cc_yes_count: number;
  cc_no_count: number;
  cc_abstain_count: number;
}
export interface DRepGovActionsVotes {
  data: DRepGovActionVote[];
  totalItems: number;
  currentPage: number;
  itemsPerPage: number;
  totalPages: number;
  totals: DRepVotingRecordTotals | null;
  totalsReason: 'registration_unavailable' | 'no_closed_actions' | null;
  updatedAt: string | null;
  epoch: number | null;
  chainEpoch: number | null;
}
