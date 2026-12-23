export type SubmissionOutcome =
  | { status: 'declined' }
  | { status: 'failed'; reason: string }
  | { status: 'rejected'; reason: string }
  | { status: 'submitted'; hash: string };

/** Nothing reached the network, so it can be tried again. */
export type UnsentOutcome = Exclude<SubmissionOutcome, { status: 'submitted' }>;

export interface DelegationResultProps {
  outcome: UnsentOutcome;
  currentName: string | null;
  onClose: () => void;
  onRetry: () => void;
}
