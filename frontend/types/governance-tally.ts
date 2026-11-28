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
  threshold: number | null;
  membersSeated: number | null;
  availability: string[];
}
export interface GovernanceTally {
  votingBodies: VotingBody[];
  securityRelevant: boolean | null;
  bootstrapPhase: boolean | null;
  tallyState: 'open' | 'final' | 'unknown';
  evaluationEpoch: number | null;
  tallies: BodyTally[];
}
