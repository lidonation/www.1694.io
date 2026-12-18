import { z } from 'zod';

const whole = z.number().int().nonnegative();
const epoch = whole;
const share = z.number().min(0).max(100);
const count = z.object({ epoch, count: whole });
const amount = z.string().regex(/^\d+$/);
function series<T extends z.ZodType>(point: T) {
  return z.object({
    source: z.string(),
    status: z.enum(['complete', 'partial', 'unavailable']),
    onRecordFromEpoch: epoch.nullable(),
    latestEpoch: epoch.nullable(),
    updatedAt: z.iso.datetime().nullable(),
    points: z.array(point),
  });
}
const turnoutAverage = z.object({
  epoch,
  percentage: share.nullable(),
  actionCount: whole,
  windowEpochs: z.literal(6),
  denominator: z.enum(['epoch_snapshot', 'current', 'mixed', 'unavailable']),
});
const turnout = series(
  z.object({
    actionId: z.string().min(1),
    closedEpoch: epoch,
    percentage: share.nullable(),
    denominator: z.enum(['epoch_snapshot', 'current', 'unavailable']),
  }),
).extend({ rollingAverage: z.array(turnoutAverage) });
export const drepAnalyticsResponse = z.object({
  period: z.object({ from: epoch, to: epoch }),
  chainEpoch: epoch,
  votingPower: series(
    z.object({
      epoch,
      delegatedToDReps: amount,
      alwaysAbstain: amount,
      alwaysNoConfidence: amount,
      total: amount,
    }),
  ),
  concentration: series(
    z.object({
      epoch,
      top10: share,
      top25: share,
      top50: share,
      top100: share,
    }),
  ),
  activeDReps: series(count),
  registeredDReps: series(count),
  delegatingAddresses: series(count).extend({ reason: z.string().nullish() }),
  turnout,
  registeredTurnout: turnout.optional(),
  registeredStake: series(z.object({ epoch, lovelace: amount })).optional(),
});
export type DRepAnalyticsResponse = z.infer<typeof drepAnalyticsResponse>;
/** One served series; the shape every DRep history read shares. */
export type DRepSeries<T> = Omit<
  DRepAnalyticsResponse['activeDReps'],
  'points'
> & { points: T[] };

/** Which DRep population the snapshot and the count charts show. */
export const drepCohorts = ['active', 'registered', 'retired'] as const;
export type DRepCohort = (typeof drepCohorts)[number];
export type DRepPopulationMode = DRepCohort | 'compare';
