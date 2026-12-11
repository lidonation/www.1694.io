import type { VoteCounts } from '../common/governance-tally.types';

export type CommitteeReviewThreshold =
  | { kind: 'required'; yesNeeded: number; denominator: number; quorum: number }
  | { kind: 'below-minimum'; active: number; minimum: number }
  | { kind: 'not-required' | 'unavailable' };

export interface CommitteeReview {
  epoch: number;
  threshold: CommitteeReviewThreshold;
  counts: VoteCounts;
  members: Array<{
    credential: string;
    name: string | null;
    own: boolean;
    vote: {
      choice: keyof VoteCounts;
      date: string | null;
      rationale: string | null;
    } | null;
  }>;
}
