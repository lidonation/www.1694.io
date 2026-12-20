/** Percentages and thresholds are on a 0–100 scale; null never means zero. */
export type VotingBody = 'drep' | 'spo' | 'committee';
export interface BodyTally {
  body: VotingBody;
  yes: number;
  no: number;
  abstain: number;
  yesStakeLovelace: string | null;
  noStakeLovelace: string | null;
  abstainStakeLovelace: string | null;
  yesPercentage: number | null;
  noPercentage: number | null;
  /** The part of noPercentage held by No ballots actually cast; the rest is stake or seats that did not vote, or default/automatic No. */
  explicitNoPercentage: number | null;
  threshold: number | null;
  /** Display only when the exact threshold is unavailable. Never used for pass/fail. */
  fallbackThreshold?: number;
  membersSeated: number | null;
  /** Committee only: partition of membersSeated, not votes cast. */
  seatedYes: number | null;
  /** Explicit No plus seated members who have not voted. */
  seatedNo: number | null;
  /** Left out of the yesPercentage/noPercentage denominator. */
  seatedAbstain: number | null;
  /** Committee only: seated members with no vote, counted in seatedNo. */
  seatedNotVoted: number | null;
  availability: string[];
}
export interface GovernanceTally {
  votingBodies: VotingBody[];
  securityRelevant: boolean | null;
  bootstrapPhase: boolean | null;
  tallyState: 'open' | 'final' | 'unknown' | 'unavailable';
  evaluationEpoch: number | null;
  tallies: BodyTally[];
}
export interface TallyAction {
  id: string;
  governance_type: string | null;
  governance_description?: unknown;
  expiration_epoch?: number | null;
  ratified_epoch: number | null;
  enacted_epoch: number | null;
  dropped_epoch: number | null;
  expired_epoch: number | null;
}
export interface TallyVote {
  voter: string;
  voter_role: string;
  vote: string;
  voting_power_lovelace: string | null;
  vote_epoch: number | null;
  epoch_stake_lovelace?: string | null;
}
/** Complete, same-epoch ledger distributions, not sums over voters. */
export interface StakeMember {
  voter: string;
  stakeLovelace: string;
  active: boolean;
  defaultVote?: 'abstain' | 'no_confidence';
}
export interface CommitteeMember {
  voter: string;
  /** Authoritative earlier hot keys; never guessed from votes. */
  voterAliases?: string[];
  eligible: boolean;
}
export interface TallyContext {
  epoch: number | null;
  parameters: Record<string, unknown> | null;
  committeeConfidence: 'normal' | 'no_confidence' | null;
  committeeThreshold: number | null;
  drepDistribution: StakeMember[] | null;
  poolDistribution: StakeMember[] | null;
  committeeMembers: CommitteeMember[] | null;
  /** True when individual committee votes could not be read; seats then come from the aggregate counts. */
  committeeVotesUnavailable?: boolean;
  /** The gateway's counted totals; when present they replace votes and distributions for counts and stake. */
  aggregate?: TallyAggregate;
}
export interface VoteCounts {
  yes: number;
  no: number;
  abstain: number;
}
/** Lovelace of one body's snapshot at the evaluation epoch, split by what its members did. */
export interface BodyLovelace {
  yes: string;
  no: string;
  abstain: string;
  notVoted: string;
  /** DReps only: stake delegated to always-no-confidence. */
  alwaysNoConfidence?: string;
  /** Pools only: stake of silent pools by their default vote; null when unread. */
  defaults?: { abstain: string; noConfidence: string } | null;
}
export interface BodyAggregate {
  votes: VoteCounts;
  /** Null when no snapshot of the epoch exists for the body. */
  lovelace: BodyLovelace | null;
}
export interface TallyAggregate {
  drep: BodyAggregate;
  spo: BodyAggregate;
  committee: VoteCounts;
}
