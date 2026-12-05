import type { Proposal } from 'src/entities/governance/proposal.entity';

export type GovernanceReadMode = 'current' | 'compare' | 'dbsync';

export interface ProposalSummary {
  id: string;
  txHash: string;
  certIndex: number;
  governanceType: Proposal['governanceType'];
  governanceDescription: unknown;
  depositLovelace: string | null;
  returnStakeAddress: string | null;
  ratifiedEpoch: number | null;
  enactedEpoch: number | null;
  droppedEpoch: number | null;
  expiredEpoch: number | null;
  expirationEpoch: number | null;
  blockTime: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export type VoteCounts = Record<string, Record<string, number>>;

export interface ProposalDetail extends ProposalSummary {
  metadata: { url: string; hash: string; body: unknown } | null;
  votes: VoteCounts;
}

export const GOVERNANCE_READ_OPTIONS = Symbol('GOVERNANCE_READ_OPTIONS');
export interface GovernanceReadOptions {
  mode: GovernanceReadMode;
  voteCounts: boolean;
  url?: string;
}

export interface CurrentProposalReader {
  search(query: string): Promise<ProposalSummary[]>;
  detail(id: string): Promise<ProposalDetail | null>;
  summaries(ids: string[]): Promise<ProposalSummary[]>;
}

export interface ChainProposalReader {
  search(query: string, current: ProposalSummary[]): Promise<ProposalSummary[]>;
  detail(id: string, withVotes: boolean): Promise<ProposalDetail | null>;
}

export interface EpochVotingPower {
  epoch: number;
  votingPowerLovelace: string;
}

export class GovernanceSourceUnavailable extends Error {
  constructor(
    readonly reason:
      | 'disabled'
      | 'network'
      | 'stale'
      | 'database'
      | 'incomplete',
  ) {
    super(`db-sync governance source unavailable: ${reason}`);
  }
}
