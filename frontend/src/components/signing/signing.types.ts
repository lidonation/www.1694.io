export interface SigningChallenge {
  challengeId: string;
  stakeAddress: string;
  networkId: number;
  /** The exact text the wallet shows; rendered and signed unchanged in every locale. */
  message: string;
  dataHex: string;
  issuedAt: string;
  expiresAt: string;
}

export type SignatureMethod = 'signed_message' | 'signed_message_offline';

export interface SignedProof {
  challengeId: string;
  signature: string;
  signatureKey: string;
  method: SignatureMethod;
}

export type WalletSignatureOutcome =
  | { kind: 'signed'; proof: SignedProof }
  | { kind: 'declined' }
  | { kind: 'cannot_sign' };
