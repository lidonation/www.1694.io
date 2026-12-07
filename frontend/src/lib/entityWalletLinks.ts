import { z } from 'zod';

const date = z.iso.datetime({ offset: true });
/** A transaction hash: 64 lowercase hex characters. */
export const txHashSchema = z.string().regex(/^[a-f0-9]{64}$/);
/** `<transaction hash>#<index>`, the index at most 255 as the metadata carries it. */
export const actionRefSchema = z
  .string()
  .regex(/^[a-f0-9]{64}#(?:0|[1-9][0-9]{0,2})$/)
  .refine((ref) => Number(ref.split('#')[1]) <= 255);
const action = z.object({
  ref: actionRefSchema,
  id: z.string().min(1),
  title: z.string().nullable(),
});
const kind = z.enum([
  'key',
  'native_script',
  'plutus_script',
  'unknown_script',
]);
const shared = z.number().int().nonnegative().nullable();
const lovelace = z.string().regex(/^(?:0|[1-9][0-9]*)$/);
/** Exactly what the transaction carries under label 1694 (spec 17 section 8.4). */
export const walletLinkMetadataSchema = z.strictObject({
  '1694': z.strictObject({
    entity: z.string().min(1).max(64),
    action: z.tuple([txHashSchema, z.number().int().min(0).max(255)]),
    nonce: z.string().regex(/^[a-f0-9]{32}$/),
  }),
});
/** The three steps of `transaction found` (#520's `WalletLinkTransactionProgress`). */
const transactionProgress = z.object({
  metadata: walletLinkMetadataSchema,
  txHash: txHashSchema.nullable(),
  blockHeight: z.number().int().nonnegative().nullable(),
  blockTime: date.nullable(),
  depth: z.number().int().nonnegative().nullable(),
  confirmations: z.number().int().positive().nullable(),
  steps: z.object({
    found: z.boolean(),
    authorised: z.boolean(),
    deep: z.boolean(),
  }),
});
const scriptKind = z.enum(['native_script', 'plutus_script', 'unknown_script']);
const rewardAccount = z.object({
  registered: z.boolean(),
  balance: lovelace,
});
const cost = z.object({
  feeLovelace: lovelace,
  depositLovelace: lovelace.nullable(),
  chargeLovelace: z.literal('0'),
});
/** `POST …/wallet-links/transaction/cost`: stated before any challenge (requirement 9). */
export const walletLinkTransactionCostSchema = cost
  .extend({
    action,
    stakeAddress: z.string().min(1),
    kind: scriptKind,
    rewardAccount,
    confirmations: z.number().int().positive(),
  })
  .refine(
    (row) => (row.depositLovelace === null) === row.rewardAccount.registered,
    'A deposit is stated only for an unregistered reward account',
  );
/** `POST …/wallet-links/transaction/challenge`: valid for 7 days. */
export const walletLinkTransactionChallengeSchema = z
  .object({
    challengeId: z.uuid(),
    stakeAddress: z.string().min(1),
    kind: scriptKind,
    metadata: walletLinkMetadataSchema,
    issuedAt: date,
    expiresAt: date,
    cost,
    confirmations: z.number().int().positive(),
  })
  .refine(
    (row) => Date.parse(row.expiresAt) > Date.parse(row.issuedAt),
    'A challenge must expire after it is issued',
  );
export const managedWalletLinkSchema = z
  .object({
    id: z.uuid(),
    stakeAddress: z.string().min(1),
    action,
    kind,
    state: z.enum([
      'linked',
      'last_confirmed',
      'proof_pending',
      'proof_failed',
      'waiting_for_person',
      'withdrawn',
      'revoked',
    ]),
    method: z
      .enum([
        'signed_message',
        'signed_message_offline',
        'transaction',
        'transaction_reviewed',
      ])
      .nullable(),
    provedAt: date.nullable(),
    issuedAt: date.nullable(),
    expiresAt: date.nullable(),
    // #520 adds the refusals of a script address's transaction.
    failure: z
      .enum([
        'another_address_signed',
        'challenge_expired',
        'challenge_used',
        'not_authorised',
        'before_challenge',
        'after_expiry',
        'rolled_back',
        'metadata_differs',
        'refused_by_reviewer',
      ])
      .nullable(),
    endedAt: date.nullable(),
    reason: z.string().nullable(),
    sharedWithActions: shared,
    /** Null for a signed message; #520 sends it on a transaction attempt. */
    transaction: transactionProgress.nullable().default(null),
  })
  .superRefine((row, ctx) => {
    const active = row.state === 'linked' || row.state === 'last_confirmed';
    if (
      (active && (!row.method || !row.provedAt)) ||
      (row.state === 'proof_pending' && (!row.issuedAt || !row.expiresAt)) ||
      (row.state === 'proof_failed' && !row.failure) ||
      (['withdrawn', 'revoked'].includes(row.state) &&
        (!row.endedAt || !row.reason?.trim()))
    )
      ctx.addIssue({ code: 'custom', message: 'Incomplete wallet link state' });
  });
export const walletLinkActionSchema = z
  .object({
    action,
    stakeAddress: z.string().min(1),
    kind,
    route: z.enum(['signed_message', 'transaction', 'person']),
    rewardAccount: z
      .object({ registered: z.boolean(), balance: z.string().regex(/^\d+$/) })
      .nullable(),
    sharedWithActions: shared,
  })
  .refine((row) => {
    const routes = {
      key: 'signed_message',
      native_script: 'transaction',
      plutus_script: 'person',
      unknown_script: 'person',
    } as const;
    return row.route === routes[row.kind];
  }, 'Inconsistent wallet link method');
export const withdrawReasonSchema = z
  .string()
  .trim()
  .min(1)
  .max(1000)
  .refine(
    (value) => !/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(value.replace(/\n/g, ' ')),
  );
export type ManagedWalletLink = z.infer<typeof managedWalletLinkSchema>;
export type WalletLinkMetadata = z.infer<typeof walletLinkMetadataSchema>;
export type WalletLinkTransactionProgress = z.infer<typeof transactionProgress>;
export type WalletLinkTransactionCost = z.infer<
  typeof walletLinkTransactionCostSchema
>;
export type WalletLinkTransactionChallenge = z.infer<
  typeof walletLinkTransactionChallengeSchema
>;
/** `<hash>#<index>` as the metadata writes it: `[hash, index]`. */
export function metadataAction(ref: string): [string, number] {
  const [txHash, index] = ref.split('#');
  return [txHash, Number(index)];
}
/** The metadata as text to copy: valid JSON, never translated. */
export const metadataText = (metadata: WalletLinkMetadata) =>
  JSON.stringify(metadata, null, 2);
export type WalletLinkAction = z.infer<typeof walletLinkActionSchema>;
