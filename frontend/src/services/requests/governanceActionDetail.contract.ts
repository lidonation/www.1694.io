import type { BodyTally } from '../../../types/governance-tally';
import { z } from 'zod';
import { actionStatuses } from '@/lib/governanceActionParams';
import { governanceActionFrameRecord } from './governanceActions.contract';

const count = z.number().int().nonnegative();
const epoch = count.nullable();
const date = z.iso.datetime().nullable();
const point = z.object({ epoch, date });
const body = z.enum(['drep', 'spo', 'committee']);
const stake = z.string().regex(/^\d+$/).nullable();
const percentage = z.number().min(0).max(100).nullable();
export const governanceActionDetailRecord = governanceActionFrameRecord.extend({
  status: z.enum(actionStatuses),
  isMandate: z.boolean(),
  submissionEpoch: epoch,
  submissionDate: date,
  updatedAt: date,
  epoch,
  chainEpoch: epoch,
  stale: z.boolean().nullable(),
  lifecycle: z.object({
    submission: point,
    votingCloses: point.nullable(),
    ratification: point.nullable(),
    enactment: point.nullable(),
    expiry: point.nullable(),
    drop: point.nullable(),
    votingDeadline: point
      .extend({ epochsLeft: z.number().int().nullable() })
      .nullable(),
    expectedEnactment: point.nullable(),
  }),
  votes: z.object({
    votingBodies: z.array(body),
    securityRelevant: z.boolean().nullable(),
    bootstrapPhase: z.boolean().nullable(),
    tallyState: z.enum(['open', 'final', 'unknown']),
    evaluationEpoch: epoch,
    tallies: z.array(
      z.object({
        body,
        yes: count,
        no: count,
        abstain: count,
        yesStakeLovelace: stake,
        noStakeLovelace: stake,
        abstainStakeLovelace: stake,
        yesPercentage: percentage,
        noPercentage: percentage,
        threshold: percentage,
        membersSeated: count.nullable(),
        seatedYes: count.nullable(),
        seatedNo: count.nullable(),
        seatedAbstain: count.nullable(),
        availability: z.array(z.string()),
      }),
    ) as z.ZodType<BodyTally[]>,
    cast: z.array(
      z.object({
        body,
        yes: count,
        no: count,
        abstain: count,
        didNotVote: count.nullable(),
      }),
    ),
  }),
  anchor: z.object({ abstract: z.string().nullable() }),
});
export type GovernanceActionDetailRecord = z.infer<
  typeof governanceActionDetailRecord
>;
