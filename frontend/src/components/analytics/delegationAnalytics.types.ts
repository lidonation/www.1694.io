import { z } from 'zod';
const whole = z.number().int().nonnegative();
const amount = z.string().regex(/^\d+$/);
const share = z.number().min(0).max(100).nullable();
const epoch = z.object({ epoch: whole });
function series<T extends z.ZodType>(point: T) {
  return z
    .object({
      source: z.string(),
      status: z.enum(['complete', 'partial', 'unavailable']),
      onRecordFromEpoch: whole.nullable(),
      latestEpoch: whole.nullable(),
      updatedAt: z.iso.datetime().nullable(),
      points: z.array(point),
      reason: z.string().nullable().optional(),
    })
    .refine(
      (s) =>
        new Set(s.points.map((p) => (p as { epoch: number }).epoch)).size ===
        s.points.length,
      'Duplicate epoch',
    );
}
const bandId = z.enum([
  'under500',
  '500to10k',
  '10kto100k',
  '100kto1m',
  '1mandmore',
]);
const movement = z.object({
  addresses: whole.nullable(),
  lovelace: amount.nullable(),
});
const sizePoint = epoch.extend({
  bands: z
    .array(
      z.object({
        id: bandId,
        addresses: whole,
        lovelace: amount,
        delegatorShare: share,
        lovelaceShare: share,
      }),
    )
    .length(5)
    .refine(
      (b) => new Set(b.map((x) => x.id)).size === 5,
      'Duplicate size band',
    ),
});
export const delegationAnalyticsResponse = z.object({
  period: z.object({ from: whole, to: whole }).refine((p) => p.from <= p.to),
  chainEpoch: whole,
  sizeBands: z
    .array(
      z.object({
        id: bandId,
        lowerLovelace: amount,
        upperLovelace: amount.nullable(),
      }),
    )
    .length(5)
    .refine(
      (b) => new Set(b.map((x) => x.id)).size === 5,
      'Duplicate size band',
    ),
  stakedAda: series(
    epoch
      .extend({
        delegatedToDReps: amount,
        automaticOptions: amount,
        noGovernanceDelegation: amount,
        total: amount,
      })
      .refine((p) => {
        const parts = [
          p.delegatedToDReps,
          p.automaticOptions,
          p.noGovernanceDelegation,
          p.total,
        ];
        if (parts.some((value) => !/^\d+$/.test(value))) return false;
        return (
          BigInt(p.delegatedToDReps) +
            BigInt(p.automaticOptions) +
            BigInt(p.noGovernanceDelegation) ===
          BigInt(p.total)
        );
      }, 'Staked parts must equal total'),
  ),
  changes: series(
    epoch.extend({ first: movement, changed: movement, removed: movement }),
  ),
  delegators: series(epoch.extend({ count: whole })),
  sizes: series(sizePoint),
  latestSize: sizePoint.nullable(),
  changedInPeriod: movement,
});
export type DelegationAnalyticsResponse = z.infer<
  typeof delegationAnalyticsResponse
>;
export type DelegationBandId = z.infer<typeof bandId>;
