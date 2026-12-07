import { z } from 'zod';

const date = z.iso.datetime({ offset: true });
const action = z.object({
  ref: z.string().regex(/^[a-f0-9]{64}#(?:0|[1-9][0-9]{0,2})$/),
  id: z.string().min(1),
  title: z.string().nullable(),
});
const kind = z.enum([
  'key',
  'native_script',
  'plutus_script',
  'unknown_script',
]);
const shared = z.number().int().nonnegative();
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
export type WalletLinkAction = z.infer<typeof walletLinkActionSchema>;
