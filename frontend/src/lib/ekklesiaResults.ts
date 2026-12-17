import { z } from 'zod';
import { syncedProposalId } from './syncedProposal';

const power = z.string().regex(/^(0|[1-9]\d*)$/);
const date = z.iso.datetime({ offset: true });
export const ballotVote = z.enum(['Yes', 'No', 'Abstain']);
const option = z.object({
  label: ballotVote,
  count: z.int().nonnegative(),
  votingPower: power,
});
const participation = z.object({
  totalVotingPower: z.record(z.string(), power),
  voterCount: z.record(z.string(), z.int().nonnegative()),
});
const result = z.object({
  source: z.literal('ekklesia'),
  proposalId: z.string().regex(syncedProposalId),
  historicalFinal: z.boolean(),
  options: z
    .array(option)
    .length(3)
    .refine((options) => new Set(options.map(({ label }) => label)).size === 3),
  participation: z.object({
    ballotParticipation: participation.nullish(),
    proposalParticipation: participation.nullish(),
    participatingAbstainers: participation.nullish(),
    drepTotalVotes: z.int().nonnegative().nullable(),
  }),
  threshold: z
    .object({
      percent: z.number().min(0).max(100),
      comparison: z.enum(['gt', 'gte']),
      met: z.boolean().nullable(),
    })
    .nullable(),
});
export const ekklesiaTallySchema = z.discriminatedUnion('state', [
  result.extend({ state: z.literal('live'), certifiedAt: z.null() }),
  result.extend({
    state: z.literal('certified'),
    certifiedAt: date,
    historicalFinal: z.literal(false),
  }),
]);
export type EkklesiaTally = z.infer<typeof ekklesiaTallySchema>;

export const budgetBallotsSchema = z.array(
  z.object({
    ballotId: z.string().min(1),
    title: z.string().min(1),
    cycleHref: z
      .string()
      .regex(
        /^\/cardano-governance-proposals\?group=[a-z0-9-]+&cycle=[a-z0-9-]+$/,
      ),
    startsAt: date.nullable(),
    endsAt: date.nullable(),
    votingPower: power.nullable(),
    proposals: z.array(
      z.object({
        id: z.string().regex(syncedProposalId),
        title: z.string().min(1),
        votes: z.array(ballotVote).min(1),
        resultState: z
          .enum(['live', 'historical-final', 'certified'])
          .nullable(),
      }),
    ),
  }),
);
