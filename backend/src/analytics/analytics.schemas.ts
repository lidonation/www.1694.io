import { z } from 'zod';
import { nonNegativeIntLike } from '../common/validation/primitives';

const epoch = nonNegativeIntLike.pipe(z.number().max(2147483647));
export const treasuryQuerySchema = z
  .object({
    from: epoch.optional(),
    to: epoch.optional(),
  })
  .refine((q) => q.from === undefined || q.to === undefined || q.from <= q.to, {
    path: ['from'],
    message: 'First epoch must not be after last epoch',
  });
export type TreasuryQuery = z.output<typeof treasuryQuerySchema>;

/** Shared epoch query validation for analytics tabs. */
export const analyticsPeriodQuerySchema = treasuryQuerySchema;
export type AnalyticsPeriodQuery = TreasuryQuery;

/** Public donor lines never include a holder/session or removed-name history. */
export const treasuryDonorNameSchema = z.strictObject({
  text: z.string(),
  kind: z.enum(['drep', 'entity']),
  href: z.string(),
  method: z.enum(['signed_message', 'signed_message_offline']),
  provedAt: z.iso.datetime(),
  lastConfirmed: z.boolean(),
});
export const treasuryDonorWalletSchema = z.strictObject({
  address: z.string(),
  additionalAddressCount: z.number().int().nonnegative(),
  stakeAddress: z.string().nullable(),
  name: treasuryDonorNameSchema.nullable(),
  cannotCarryName: z.enum(['script', 'no_stake_key']).nullable(),
});
export const treasuryDonationSchema = z.strictObject({
  epoch: z.number().int().nonnegative(),
  reference: z.string(),
  transaction: z.string(),
  amount: z.string().regex(/^\d+$/),
  occurredAt: z.iso.datetime(),
  payingAddresses: z
    .array(
      z.strictObject({
        address: z.string(),
        stake_address: z.string().nullable(),
      }),
    )
    .nullable(),
  kind: z.enum(['donation', 'deposit_not_returned']),
  depositKind: z.enum(['proposal_deposit', 'pool_deposit']).nullable(),
  wallets: z.array(treasuryDonorWalletSchema),
});
export type TreasuryDonorWallet = z.infer<typeof treasuryDonorWalletSchema>;
export type TreasuryDonorName = z.infer<typeof treasuryDonorNameSchema>;
