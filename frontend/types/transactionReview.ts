import type { ReactNode } from 'react';
import type { Protocol } from '../src/models/wallet';

export interface TransactionReview {
  expectedStakeAddress: string;
  protocolParams: Protocol;
  summary: ReactNode;
  autoSign: boolean;
  beforeSubmit?: (hash: string) => Promise<void>;
  onSubmitting?: (hash: string) => void;
  delegation?: { targetName: string; currentName: string | null };
}

export type DelegationMatchScore = {
  matchedActions: number;
  sharedActions: number;
  percentage: number;
};

export type DelegationMatchContext = {
  stakeAddress: string;
  currentId: string;
  currentScore?: DelegationMatchScore;
  targetScore: DelegationMatchScore;
};

export interface DelegationConfirmationProps {
  targetId: string;
  ownDrepRetirement?: { id: string; deposit: string };
  isRetired: boolean;
  match?: DelegationMatchContext;
  stakeKey: string;
  stakeAddress: string;
  registrationRequired: boolean;
  autoSign: boolean;
  onContinue: (review: TransactionReview) => void;
  onCancel: () => void;
}
