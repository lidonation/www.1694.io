import type { CardanoSignerChallenge } from './auth.dto';

/** Separate namespaces prevent a proof being used for sign-in or another purpose. */
export type ProofPurpose = 'donor_name' | 'entity_wallet_link';
export interface ProofBinding {
  purpose: ProofPurpose;
  /** SHA-256 of the authenticated session cookie, never the cookie itself. */
  sessionId: string;
}
export interface BoundChallenge<T = unknown> extends CardanoSignerChallenge {
  purpose: ProofPurpose;
  sessionId: string;
  issuedAt: string;
  nonce: string;
  context: T;
}
export interface StakeSignature {
  stakeKey: string;
  challengeId?: string;
  signature: string;
  signatureKey: string;
}
