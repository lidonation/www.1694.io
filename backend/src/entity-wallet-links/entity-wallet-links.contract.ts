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

export type LinkMethod =
  | 'signed_message'
  | 'signed_message_offline'
  /** A native script's own transaction, checked by the chain watcher (#520). */
  | 'transaction'
  /** A Plutus script's transaction, published by a person at Lido Nation. */
  | 'transaction_reviewed';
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
  | 'another_address_signed'
  | 'challenge_expired'
  | 'challenge_used'
  /** The return credential did not have to authorise the transaction. */
  | 'not_authorised'
  /** In a block before the challenge was issued. */
  | 'before_challenge'
  /** In a block after the challenge expired. */
  | 'after_expiry'
  /** The block was rolled back after the challenge expired. */
  | 'rolled_back'
  /** The metadata under label 1694 is not exactly the challenge. */
  | 'metadata_differs'
  /** A person at Lido Nation refused a Plutus script's link; `reason` says why. */
  | 'refused_by_reviewer';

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
/**
 * The transaction of a script address (spec 17 section 8.4), from #519's Preview proof.
 * Fee: the largest of the four accepted kinds measured (181,385 lovelace).
 * Deposit: the refundable reward-account deposit, only when the account is not registered.
 */
export const TRANSACTION_COST = {
  feeLovelace: '181385',
  depositLovelace: '2000000',
} as const;
export const TRANSACTION_CHALLENGE_DAYS = 7;
/**
 * Canonical successor blocks, not counting the block that included it, before a
 * transaction proof is used. Preview: 432, approved 6 December 2026 (#519).
 * Mainnet: none until set, so the route is not offered. The queue's
 * `wallet-link-proof` worker reads the same rule.
 */
export function transactionConfirmations(
  network: 'mainnet' | 'preview',
  mainnetSetting?: string,
): number | null {
  if (network === 'preview') return 432;
  const value = mainnetSetting?.trim();
  return value && /^[1-9][0-9]{0,5}$/.test(value) ? Number(value) : null;
}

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
  sharedWithActions: number | null;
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
/** `POST /entities/:slug/wallet-links/transaction/cost`: stated before any challenge (requirement 9). */
export interface WalletLinkTransactionCost {
  action: { ref: string; id: string; title: string | null };
  stakeAddress: string;
  kind: Exclude<ReturnAddressKind, 'key'>;
  rewardAccount: RewardAccount;
  feeLovelace: string;
  /** Refundable; null when the reward account is already registered. */
  depositLovelace: string | null;
  /** 1694.io charges nothing. */
  chargeLovelace: '0';
  confirmations: number;
}
/** Exactly what the transaction carries under label 1694 (spec 17 section 8.4). */
export interface WalletLinkMetadata {
  '1694': { entity: string; action: [string, number]; nonce: string };
}
/** `POST /entities/:slug/wallet-links/transaction/challenge`. */
export interface WalletLinkTransactionChallenge {
  challengeId: string;
  stakeAddress: string;
  kind: Exclude<ReturnAddressKind, 'key'>;
  metadata: WalletLinkMetadata;
  issuedAt: string;
  expiresAt: string;
  cost: Pick<
    WalletLinkTransactionCost,
    'feeLovelace' | 'depositLovelace' | 'chargeLovelace'
  >;
  confirmations: number;
}
/** The three steps of `transaction found`, for a transaction attempt. */
export interface WalletLinkTransactionProgress {
  metadata: WalletLinkMetadata;
  txHash: string | null;
  blockHeight: number | null;
  blockTime: string | null;
  /** Successor blocks when last checked, not counting the including block. */
  depth: number | null;
  confirmations: number | null;
  steps: { found: boolean; authorised: boolean; deep: boolean };
}

/** A link as the public profile shows it: only Linked and Last confirmed. */
export interface PublicLinkedWallet {
  id: string;
  stakeAddress: string;
  action: { ref: string; id: string; title: string | null };
  method: LinkMethod;
  state: 'linked' | 'last_confirmed';
  provedAt: string;
  sharedWithActions: number | null;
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
  sharedWithActions: number | null;
  /** Null for a signed message. */
  transaction: WalletLinkTransactionProgress | null;
}

const reviewReason = z.string().trim().min(1).max(5000);
/** `POST /entity-review/plutus/:id/decision`; a refusal without a reason is refused (422). */
export const plutusDecisionSchema = z.discriminatedUnion('decision', [
  z.strictObject({ decision: z.literal('publish') }),
  z.strictObject({ decision: z.literal('refuse'), reason: reviewReason }),
]);
export type PlutusDecisionInput = z.infer<typeof plutusDecisionSchema>;
/** One item of the Plutus queue (spec 18 sections 5.4 and 11). */
export interface PlutusReviewItem {
  id: string;
  entity: { id: string; name: string; slug: string | null };
  action: {
    ref: string;
    id: string;
    title: string | null;
    stakeAddress: string;
  };
  transaction: {
    hash: string;
    index: number | null;
    blockHeight: number;
    blockTime: string;
    metadata: WalletLinkMetadata;
  };
  script: {
    hash: string;
    version: 'plutusV1' | 'plutusV2' | 'plutusV3';
    size: number | null;
    cbor: string;
    explorerUrl: string;
  };
  issuedAt: string;
  foundAt: string;
}

/** Exact public Record templates; the reason is the separate `reason` field. */
export const walletLinkChanges = {
  signed_message: 'Wallet linked by signed message',
  signed_message_offline: 'Wallet linked by signed message, signed offline',
  /** Written by the queue's chain watcher with the link; keep both strings equal. */
  transaction: 'Wallet linked by transaction',
  withdrawn: 'Wallet link withdrawn',
  revoked: 'Wallet link revoked',
} as const;
