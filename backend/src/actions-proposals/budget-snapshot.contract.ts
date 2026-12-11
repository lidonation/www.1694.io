import type { BudgetTally } from './budget-interaction.contract';

export type BudgetSnapshotReference = {
  id: string;
  epoch: number;
  capturedAt: string;
  source: string;
};
export type BudgetSnapshotThreshold = {
  percent: number;
  comparison: 'gt' | 'gte';
  basis: string;
} | null;

/** A complete close-time response set, not a later fetch or an upstream counter. */
export type BudgetClosePoll = {
  proposalId: string;
  pollId: string;
  responses: {
    id: string;
    drepId: string;
    vote: boolean;
    withdrawn: boolean;
    createdAt: string | null;
  }[];
};

/** Only a coordinated close producer may write this, in the cycle-close transaction.
 * No HTTP input or historical/live reconstruction path is provided.
 */
export type BudgetCloseCapture = {
  reference: BudgetSnapshotReference;
  threshold: BudgetSnapshotThreshold;
  powers: { drepId: string; powerAda: string | null }[];
  polls: BudgetClosePoll[];
};
export type BudgetFinalTally = BudgetTally & {
  state: 'final';
  snapshot: string;
  snapshotReference: BudgetSnapshotReference;
  threshold: BudgetSnapshotThreshold;
};
