import { actionTurnout } from './actionTurnout.contract';
import { z } from 'zod';
import { actionCards } from './governanceActionCards.contract';
import { actionStatuses } from '@/lib/governanceActionParams';
import {
  canonicalActionId,
  governanceActionFrameRecord,
} from './governanceActions.contract';
import { governanceTally, votingBody } from '../governanceTally.schema';

const count = z.number().int().nonnegative();
// Records cached before the ballot breakdown had no per-choice stake.
const ballotStake = z.string().regex(/^\d+$/).nullable().optional();
const epoch = count.nullable();
const date = z.iso.datetime().nullable();
const point = z.object({ epoch, date });
const actionLink = z.object({
  id: canonicalActionId,
  title: z.string().nullable(),
});
export const governanceActionDetailRecord = governanceActionFrameRecord.extend({
  // Only the list reports `pending`; the record resolves its own lifecycle.
  status: z.enum(actionStatuses).exclude(['pending']),
  isMandate: z.boolean(),
  isNetChangeLimit: z.boolean().optional(),
  submissionEpoch: epoch,
  expirationEpoch: epoch.optional(),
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
  // Optional so a page served by an older API still renders.
  force: z
    .object({
      state: z.enum(['in_force', 'partially_in_force', 'not_in_force']),
      replacedBy: z.array(actionLink),
      replaces: z.array(
        actionLink.extend({ effect: z.enum(['repeals', 'amends']) }),
      ),
    })
    .nullable()
    .optional(),
  turnout: actionTurnout.optional(),
  votes: governanceTally.extend({
    cast: z.array(
      z.object({
        body: votingBody,
        yes: count,
        no: count,
        abstain: count,
        didNotVote: count.nullable(),
        yesStakeLovelace: ballotStake,
        noStakeLovelace: ballotStake,
        abstainStakeLovelace: ballotStake,
        didNotVoteStakeLovelace: ballotStake,
        didNotVoteMembers: z.array(z.string()).nullable().optional(),
      }),
    ),
  }),
  ...actionCards.shape,
});
export type GovernanceActionDetailRecord = z.infer<
  typeof governanceActionDetailRecord
>;
