export interface ClaimChallenge {
  challengeId: string;
  drepId: string;
  message: string;
  auxiliaryData: string;
  expiresAt: string;
}

export interface ClaimProof {
  challengeId: string;
  kind: 'transaction' | 'message';
  key: string;
  signature: string;
  body?: string;
}
