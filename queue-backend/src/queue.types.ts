export enum Queues {
  BUDGET_SNAPSHOTS = 'budget-snapshots',
  DELEGATOR_STAKE_EPOCH = 'delegator-stake-epoch',
  DREP_STAKE_EPOCH = 'drep-stake-epoch',
  COMMITTEE_STATE = 'committee-state',
  DREP_CLAIM = 'drep-claim',
  STAKE_SYNC = 'stake-sync',
  GOVERNANCE_SYNC = 'governance-sync',
  DREP_VOTES_SYNC = 'drep-votes-sync',
  PROPOSALS_SYNC = 'proposals-sync',
  TIMELINE_WATCHER = 'timeline-watcher',
  TREASURY_HISTORY = 'treasury-history',
  DELEGATION_STAKE_HISTORY = 'delegation-stake-history',
  WALLET_LINK_PROOF = 'wallet-link-proof',
  CIP179_INDEX = 'cip179-index',
}

export enum JobTypes {
  BUDGET_SNAPSHOTS = 'budget-snapshots-job',
  DREP_CLAIM = 'drep-claim-job',
  STAKE_SYNC = 'stake-sync-job',
  GOVERNANCE_SYNC = 'governance-sync-job',
  DREP_VOTES_SYNC = 'drep-votes-sync-job',
  PROPOSALS_SYNC = 'proposals-sync-job',
  TIMELINE_WATCHER = 'timeline-watcher-job',
}

export type DRepClaimJobData = {
  stakeKey: string;
  signature: string;
  signatureKey: string;
};

export type DRepClaimJobResponse = {
  success: boolean;
  message: string;
  isRegistered?: boolean;
  stakeKey?: string;
  signature?: string;
  signatureKey?: string;
  view?: string;
  deposit?: string;
  retired?: boolean;
};

export class createDrepDto {
  stake_addr?: string;
  voter_id?: string;
  drep_bech32?: string;
  signatures: {
    signature: string;
    key: string;
    type: 'drep' | 'signer';
  }[];
}

export type StakeSyncJobData = {
  epochNo?: number;
};

export type StakeSyncJobResponse = {
  success: boolean;
  message: string;
  updatedDRepsCount?: number;
  updatedDelegatorsCount?: number;
  epochNo?: number;
};

export type GovernanceSyncJobData = {
  forceRefresh?: boolean;
  syncOnly?: 'dreps' | 'delegators' | 'proposals' | 'metadata-votes';
};

export type GovernanceSyncJobResponse = {
  delegatorReconciliation?: 'complete' | 'upsert-only';
  success: boolean;
  message: string;
  drepsCount?: number;
  proposalsCount?: number;
  votesCount?: number;
  delegatorsCount?: number;
};

export type DrepVotesSyncJobData = {
  forceRefresh?: boolean;
};

export type DrepVotesSyncJobResponse = {
  success: boolean;
  message: string;
  drepVotesCount?: number;
  processedDreps?: number;
  unplacedVotes?: number;
};

export type ProposalsSyncJobData = {
  backfill?: boolean;
  syncOnly?: 'facts-backfill';
  forceRefresh?: boolean;
};

export type ProposalsSyncJobResponse = {
  success: boolean;
  message: string;
  proposalsCount?: number;
  metadataCount?: number;
};
