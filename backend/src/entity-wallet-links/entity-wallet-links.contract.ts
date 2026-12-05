import { z } from 'zod';

/** Kind of a deposit return address; decides the one method offered for it (requirement 7). */
export type ReturnAddressKind =
  | 'key'
  | 'native_script'
  | 'plutus_script'
  /** A script hash with no script on chain yet: a person decides, never an automatic route. */
  | 'unknown_script';
export type LinkRoute = 'signed_message' | 'transaction' | 'person';
export const routeFor = (kind: ReturnAddressKind): LinkRoute =>
  kind === 'key'
    ? 'signed_message'
    : kind === 'native_script'
      ? 'transaction'
      : 'person';

export type LinkMethod = 'signed_message' | 'signed_message_offline';
export type LinkState =
  | 'linked'
  | 'last_confirmed'
  | 'proof_pending'
  | 'proof_failed'
  | 'waiting_for_person'
  | 'withdrawn'
  | 'revoked';
/** Codes the page can explain in a sentence. */
export type ProofFailure =
  'another_address_signed' | 'challenge_expired' | 'challenge_used';

export const actionRefSchema = z
  .string()
  .regex(/^[a-f0-9]{64}#(?:0|[1-9][0-9]{0,2})$/)
  .refine((v) => Number(v.split('#')[1]) <= 255, 'Invalid action index');
export const walletLinkIdSchema = z.uuid();
export const walletLinkChallengeSchema = z.strictObject({
  action: actionRefSchema,
});
const coseHex = z
  .string()
  .min(2)
  .max(32768)
  .regex(/^(?:[0-9a-fA-F]{2})+$/);
/** The offline signing file uploads this same object; there is no other verifier. */
export const walletLinkProofSchema = z.strictObject({
  challengeId: z.uuid(),
  action: actionRefSchema,
  signature: coseHex,
  signatureKey: coseHex,
  method: z
    .enum(['signed_message', 'signed_message_offline'])
    .default('signed_message'),
});
const reason = z
  .string()
  .trim()
  .min(1)
  .max(1000)
  .refine((v) => !/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(v.replace(/\n/g, ' ')), {
    message: 'Remove control characters',
  });
/** Published in the Record as written (spec 17 section 16 #15); never translated. */
export const walletLinkEndSchema = z.strictObject({ reason });
export type WalletLinkChallengeInput = z.infer<
  typeof walletLinkChallengeSchema
>;
export type WalletLinkProofInput = z.infer<typeof walletLinkProofSchema>;
export type WalletLinkEndInput = z.infer<typeof walletLinkEndSchema>;

export interface WalletLinkSession {
  stakeKey: string;
  /** SHA-256 of the session cookie. */
  sessionId: string;
}
export interface WalletLinkContext {
  network: 'mainnet' | 'preview';
  entityId: string;
  /** `<transaction hash>#<index>` */
  action: string;
}

export interface RewardAccount {
  registered: boolean;
  /** Withdrawable reward balance, exact lovelace. */
  balance: string;
}
/** `GET /entities/:slug/wallet-links/actions`, for the manager only. */
export interface WalletLinkActionOption {
  action: { ref: string; id: string; title: string | null };
  stakeAddress: string;
  kind: ReturnAddressKind;
  route: LinkRoute;
  /** Null when the chain could not be read; the page then omits the line. */
  rewardAccount: RewardAccount | null;
  /** Other governance actions that return to the same address. */
  sharedWithActions: number;
}
export interface WalletLinkChallenge {
  challengeId: string;
  stakeAddress: string;
  networkId: number;
  /** Exact English text the wallet shows and signs. */
  message: string;
  dataHex: string;
  issuedAt: string;
  expiresAt: string;
}
/** A link as the public profile shows it: only Linked and Last confirmed. */
export interface PublicLinkedWallet {
  id: string;
  stakeAddress: string;
  action: { ref: string; id: string; title: string | null };
  method: LinkMethod;
  state: 'linked' | 'last_confirmed';
  provedAt: string;
  sharedWithActions: number;
}
/** A row of the manager's Linked wallets tab, in any of the seven states. */
export interface ManagedWalletLink {
  id: string;
  stakeAddress: string;
  action: { ref: string; id: string; title: string | null };
  kind: ReturnAddressKind;
  state: LinkState;
  method: LinkMethod | null;
  provedAt: string | null;
  issuedAt: string | null;
  expiresAt: string | null;
  failure: ProofFailure | null;
  endedAt: string | null;
  reason: string | null;
  sharedWithActions: number;
}

/** Exact public Record templates; the reason is the separate `reason` field. */
export const walletLinkChanges = {
  signed_message: 'Wallet linked by signed message',
  signed_message_offline: 'Wallet linked by signed message, signed offline',
  withdrawn: 'Wallet link withdrawn',
  revoked: 'Wallet link revoked',
} as const;
