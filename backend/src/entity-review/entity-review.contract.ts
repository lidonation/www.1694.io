import { z } from 'zod';
import { entityNetworkSchema } from '../entity-registry/entity-registry.schema';

export const reviewEntityParamsSchema = z.object({
  entityId: z
    .string()
    .regex(/^ent_[a-z0-9]+(?:[_-][a-z0-9]+)*$/)
    .max(200),
});
export const reviewTieSchema = z.object({
  kind: z.literal('proposal'),
  proposalSource: z
    .string()
    .min(1)
    .max(500)
    .refine((v) => v.trim().length > 0),
  proposalId: z
    .string()
    .min(1)
    .max(500)
    .refine((v) => v.trim().length > 0),
  basis: z
    .string()
    .min(1)
    .max(20000)
    .refine((v) => v.trim().length > 0),
});
export type ReviewTie = z.infer<typeof reviewTieSchema>;
export type ReviewNetwork = z.infer<typeof entityNetworkSchema>;
export const reviewChanges = {
  action_tied: 'Governance action tied',
  action_untied: 'Governance action tie removed',
  proposal_tied: 'Proposal tied',
  proposal_untied: 'Proposal tie removed',
} as const;
export type ReviewDecision = keyof typeof reviewChanges;
/** Decisions whose public Record entry is always a template, never a plain label. */
export type TemplatedReviewDecision =
  | 'drep_linked'
  | 'drep_unlinked'
  | 'work_added'
  | 'work_linked'
  | 'work_unlinked';
/** Decisions that change nothing public, so they leave no Record entry. */
export type PrivateReviewDecision = 'tie_refused' | 'work_refused';
export type Reviewer = { stakeKey: string; network: ReviewNetwork };

/** What waits in each queue, for the account menu and the queue column. */
export type ReviewQueueCounts = {
  claims: number;
  disputes: number;
  /** Entities with changes waiting: one item is one entity's changes. */
  changes: number;
  /** Plutus links waiting for a person (#520); the same filter as `GET /entity-review/plutus`. */
  plutus: number;
  ties: number;
  /** Enacted withdrawals nobody has matched (#878). Null, and not in the total, when the gateway cannot say. */
  treasury: number | null;
  /** Projects and open requests whose kind of work nobody has confirmed (#941). Null, and not in the total, when they could not be read. */
  kinds: number | null;
  total: number;
};
