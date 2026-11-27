export type SubmissionOutcome =
  | { status: 'declined' }
  | { status: 'failed'; reason: string }
  | { status: 'rejected'; reason: string }
  | { status: 'submitted'; hash: string };

export type TransactionOutcome =
  | SubmissionOutcome
  | { status: 'confirmed'; hash: string }
  | { status: 'timedOut'; hash: string };

export interface DelegationResultProps {
  outcome: TransactionOutcome;
  targetId: string;
  targetName: string;
  currentName: string | null;
  onClose: () => void;
  onRetry: () => void;
  onCheckAgain: () => void;
}
