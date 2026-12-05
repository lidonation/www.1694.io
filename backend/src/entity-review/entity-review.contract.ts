import { z } from 'zod';
import { entityNetworkSchema } from '../entity-registry/entity-registry.schema';

export const reviewEntityParamsSchema = z.strictObject({
  entityId: z
    .string()
    .regex(/^ent_[a-z0-9]+(?:[_-][a-z0-9]+)*$/)
    .max(200),
});
export const reviewTieSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('action'),
    actionRef: z
      .string()
      .regex(/^[a-f0-9]{64}#(?:0|[1-9][0-9]{0,9})$/)
      .refine((v) => Number(v.split('#')[1]) <= 2147483647),
    basis: z.string().trim().min(1).max(20000),
  }),
  z.strictObject({
    kind: z.literal('proposal'),
    proposalSource: z.string().trim().min(1).max(500),
    proposalId: z.string().trim().min(1).max(500),
    basis: z.string().trim().min(1).max(20000),
  }),
]);
export type ReviewTie = z.infer<typeof reviewTieSchema>;
export type ReviewNetwork = z.infer<typeof entityNetworkSchema>;
export const reviewChanges = {
  action_tied: 'Governance action tied',
  action_untied: 'Governance action tie removed',
  proposal_tied: 'Proposal tied',
  proposal_untied: 'Proposal tie removed',
} as const;
export type ReviewDecision = keyof typeof reviewChanges;
export type Reviewer = { stakeKey: string; network: ReviewNetwork };
