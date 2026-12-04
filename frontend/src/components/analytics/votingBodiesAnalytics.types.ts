import { z } from 'zod';
import { actionTypes } from '@/lib/governanceActionParams';
import { actionTypeKeys } from '@/components/governance/actionPresentation';
export const votingActionTypes = actionTypes.map(
  (type) => actionTypeKeys[type],
);

const whole = z.number().int().nonnegative();
const share = z.number().min(0).max(100).nullable();
const body = z.enum(['drep', 'spo', 'committee']);
const type = z.enum(votingActionTypes);
function series<T extends z.ZodType>(point: T) {
  return z.object({
    source: z.string(),
    status: z.enum(['complete', 'partial', 'unavailable']),
    onRecordFromEpoch: whole.nullable(),
    latestEpoch: whole.nullable(),
    updatedAt: z.iso.datetime().nullable(),
    points: z.array(point),
  });
}
export const votingBodiesAnalyticsResponse = z.object({
  period: z.object({ from: whole, to: whole }).refine((p) => p.from <= p.to),
  chainEpoch: whole,
  closedActions: whole.nullable(),
  votesByType: series(
    z.object({
      type,
      body,
      closedActions: whole,
      eligibleActions: whole,
      votedActions: whole,
      sharesRecorded: whole,
      turnoutRecorded: whole,
      yes: share,
      no: share,
      abstain: share,
      turnout: share,
    }),
  ).refine(
    (s) =>
      new Set(s.points.map((p) => `${p.type}:${p.body}`)).size ===
      s.points.length,
    'Duplicate body/type',
  ),
  turnout: series(
    z.object({
      actionId: z.string().min(1),
      closedEpoch: whole,
      type,
      body,
      yes: share,
      no: share,
      abstain: share,
      turnout: share,
      threshold: z.number().min(0).max(1).nullable(),
      denominator: z.enum([
        'epoch_snapshot',
        'current',
        'seats',
        'unavailable',
      ]),
      reasons: z.array(z.string()),
    }),
  ).refine(
    (s) =>
      new Set(s.points.map((p) => `${p.actionId}:${p.body}`)).size ===
      s.points.length,
    'Duplicate action/body',
  ),
  committee: series(
    z.object({
      epoch: whole,
      seated: whole.nullable(),
      minimumSize: whole.nullable(),
      threshold: z.number().min(0).max(1).nullable(),
      members: z
        .array(
          z.object({
            coldCredential: z.string().min(1),
            termEnd: whole,
            name: z.string().optional(),
          }),
        )
        .nullable(),
      reasons: z.array(z.string()),
    }),
  ).refine(
    (s) => new Set(s.points.map((p) => p.epoch)).size === s.points.length,
    'Duplicate committee epoch',
  ),
  coverage: z.object({ poolSnapshotsFromEpoch: whole.nullable() }),
});
export type VotingBodiesAnalyticsResponse = z.infer<
  typeof votingBodiesAnalyticsResponse
>;
export type VotingBody = z.infer<typeof body>;
export type BodyTypeAverage =
  VotingBodiesAnalyticsResponse['votesByType']['points'][number];
