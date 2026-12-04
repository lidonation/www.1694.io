import { z } from 'zod';
import { actionTypes } from '@/lib/governanceActionParams';

const whole = z.number().int().nonnegative();
const type = z.enum(actionTypes);
const hasAllTypes = (rows: readonly { type?: string }[]) =>
  rows.length === actionTypes.length &&
  new Set(rows.map((r) => r.type)).size === actionTypes.length;
const median = z.number().nonnegative().nullable();
const timingMedian = z.object({
  count: whole,
  epochsToRatification: median,
  epochsToEnactment: median,
});
function part<T extends z.ZodType>(data: T) {
  return z
    .object({
      status: z.enum(['complete', 'partial', 'unavailable']),
      source: z.object({
        name: z.string(),
        latestEpoch: whole.nullable(),
        readAt: z.iso.datetime().nullable(),
        readAtKind: z
          .enum(['successful_sync', 'record_update', 'curated_read'])
          .nullable(),
      }),
      onRecordFrom: whole.nullable(),
      reasons: z.array(z.string()),
      data: data.nullable(),
    })
    .refine(
      (p) => (p.status === 'unavailable') === (Reflect.get(p, 'data') === null),
      'Unavailable data must be null',
    );
}
const outcomes = z
  .object({
    type,
    submitted: whole,
    enacted: whole,
    expired: whole,
    dropped: whole,
    live: whole,
  })
  .refine(
    (r) => r.submitted === r.enacted + r.expired + r.dropped + r.live,
    'Outcomes must account for submitted actions',
  );
export const governanceActionsAnalyticsResponse = z.object({
  network: z.enum(['mainnet', 'preview']),
  chainEpoch: whole.nullable(),
  period: z
    .object({
      from: whole,
      to: whole,
      requestedTo: whole.nullable(),
      clamped: z.boolean(),
      horizonSource: z.enum(['chain', 'proposals_sync']),
    })
    .refine((p) => p.from <= p.to),
  actions: part(
    z.object({
      throughEpoch: whole,
      submitted: z.array(
        z.object({
          epoch: whole,
          types: z
            .array(z.object({ type, count: whole }))
            .refine(hasAllTypes, 'Every action type must appear once'),
        }),
      ),
      outcomes: z
        .array(outcomes)
        .refine(hasAllTypes, 'Every action type must appear once'),
      inVoting: z.array(z.object({ epoch: whole, count: whole })),
      timing: z.object({
        actions: z.array(
          z.object({
            actionId: z.string().min(1),
            type,
            submittedEpoch: whole,
            ratifiedEpoch: whole,
            enactedEpoch: whole,
            epochsToRatification: whole,
            epochsToEnactment: whole,
          }),
        ),
        overall: timingMedian,
        byType: z
          .array(timingMedian.extend({ type, canEnact: z.boolean() }))
          .refine(hasAllTypes, 'Every action type must appear once'),
      }),
      keyFigures: z.object({
        submittedInPeriod: whole,
        submittedSince507: whole,
        inVotingNow: whole,
        treasuryWithdrawalsInVotingNow: whole,
        nowEpoch: whole,
        enactedInPeriod: whole,
        votingClosedInPeriod: whole,
        medianEpochsToEnactment: median,
      }),
    }),
  ),
  depositsLocked: part(
    z.array(z.object({ epoch: whole, amount: z.string().regex(/^\d+$/) })),
  ),
});
export type GovernanceActionsAnalyticsResponse = z.infer<
  typeof governanceActionsAnalyticsResponse
>;
