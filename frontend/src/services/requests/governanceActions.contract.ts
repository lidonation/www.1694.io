import { z } from 'zod';
import { actionTypes, actionStatuses } from '@/lib/governanceActionParams';
import { canonicalGovernanceActionId } from '@/lib/governanceActionId';

export const canonicalActionId = z
  .string()
  .refine((id) => canonicalGovernanceActionId(id) === id);
const count = z.number().int().nonnegative();
const epoch = count.nullable();
const date = z.string().nullable();
const group = z.object({ slug: z.string(), name: z.string() }).nullable();
const cycle = z.object({ slug: z.string(), label: z.string() }).nullable();
const freshness = {
  updatedAt: date,
  epoch,
  chainEpoch: epoch,
  stale: z.boolean().nullable(),
};
const pagination = z.object({
  totalItems: count,
  currentPage: z.number().int().positive(),
  itemsPerPage: z.number().int().positive().max(100),
  totalPages: count,
});
export const governanceActionsPage = z.object({
  data: z.array(
    z.object({
      id: z.string(),
      txHash: z.string(),
      certIndex: count,
      title: z.string().nullable(),
      type: z.enum(actionTypes),
      status: z.enum(actionStatuses),
      statusEpoch: epoch,
      statusDate: date,
      expirationEpoch: epoch,
      expirationDate: date,
      submissionEpoch: epoch,
      submissionDate: date,
      withdrawalTotalLovelace: z.string().regex(/^\d+$/).nullable(),
      group,
      cycle,
      isMandate: z.boolean().nullable(),
    }),
  ),
  ...pagination.shape,
  ...freshness,
});
// Only the identity/head facts consumed by route frames are retained here.
// The record's cards and tally are owned by the following page tickets.
export const governanceActionFrameRecord = z.object({
  id: canonicalActionId,
  title: z.string().nullable(),
  type: z.enum(actionTypes).nullable(),
  votes: z.object({
    votingBodies: z.array(z.enum(['drep', 'spo', 'committee'])),
    bootstrapPhase: z.boolean().nullable(),
  }),
});
const vote = z.enum(['yes', 'no', 'abstain']);
const counts = z.object({
  yes: count,
  no: count,
  abstain: count,
  didNotVote: count,
});
export const governanceActionVotesPage = z.object({
  id: z.string(),
  canonicalId: canonicalActionId,
  items: z.array(
    z.object({
      voterId: z.string(),
      name: z.string().nullable(),
      ticker: z.string().nullable(),
      isScript: z.boolean().nullable(),
      vote: vote.nullable(),
      votingPowerLovelace: z.string().regex(/^\d+$/).nullable(),
      powerEpoch: epoch,
      powerSource: z.literal('stored_vote').nullable(),
      epoch,
      date,
      txHash: z.string().nullable(),
      rationale: z
        .object({ url: z.string(), hash: z.string().nullable() })
        .nullable(),
      replacedVote: z.object({ vote, epoch }).nullable(),
    }),
  ),
  meta: pagination,
  counts: z.object({
    dreps: counts,
    pools: counts,
    committee: counts.nullable(),
  }),
  committeeState: z.enum(['available', 'unavailable']),
});
export type GovernanceActionsPage = z.infer<typeof governanceActionsPage>;
export type GovernanceActionFrameRecord = z.infer<
  typeof governanceActionFrameRecord
>;
export type GovernanceActionVotesPage = z.infer<
  typeof governanceActionVotesPage
>;
export type GovernanceActionVote = GovernanceActionVotesPage['items'][number];
export type ActionRead<T> =
  | { kind: 'ok'; data: T }
  | { kind: 'not-found' }
  | { kind: 'unavailable'; upstreamStatus?: number };
