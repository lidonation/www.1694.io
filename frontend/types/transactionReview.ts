import type { ReactNode } from 'react';
import type { Protocol } from '../src/models/wallet';

export interface TransactionReview {
  expectedStakeAddress: string;
  protocolParams: Protocol;
  summary: ReactNode;
  autoSign: boolean;
}

export interface DelegationConfirmationProps {
  targetId: string;
  ownDrepRetirement?: { id: string; deposit: string };
  isRetired: boolean;
  stakeKey: string;
  stakeAddress: string;
  registrationRequired: boolean;
  autoSign: boolean;
  onContinue: (review: TransactionReview) => void;
  onCancel: () => void;
}
