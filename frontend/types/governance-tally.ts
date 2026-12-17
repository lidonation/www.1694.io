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
