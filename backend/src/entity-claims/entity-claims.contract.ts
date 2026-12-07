import { z } from 'zod';
import { messageLocaleSchema } from '../entity-messages/entity-message.contract';
import type { ReviewEntity } from '../entity-review/review-entity';

const text = (max: number) => z.string().trim().min(1).max(max);
export const claimIdSchema = z.uuid();
export const submitEntityClaimSchema = z.object({
  locale: messageLocaleSchema.optional(),
  code: z.string().regex(/^1694-claim-[A-Z2-9]{4}-[A-Z2-9]{4}$/),
  name: text(200),
  role: text(200),
  email: z.email().max(254),
  publishedCodeUrl: z
    .url()
    .max(2000)
    .refine((value) => {
      const url = new URL(value);
      return url.protocol === 'https:' && !url.username && !url.password;
    }, 'Use an https:// link without credentials'),
  note: z.string().trim().max(5000).default(''),
  authorised: z.literal(true),
});
export type SubmitEntityClaim = z.infer<typeof submitEntityClaimSchema>;
export const confirmEntityClaimSchema = z.object({
  token: z.string().regex(/^[a-f0-9]{64}$/),
});
export const decideEntityClaimSchema = z.discriminatedUnion('decision', [
  z.object({ decision: z.literal('start_review') }),
  z.object({ decision: z.literal('approve') }),
  z.object({ decision: z.literal('decline'), reason: text(5000) }),
]);
export type DecideEntityClaim = z.infer<typeof decideEntityClaimSchema>;
export type EntityClaimState =
  'submitted' | 'in_review' | 'approved' | 'declined' | 'ended';
/** Who ended an approved claim: the manager who stopped, or a reviewer who removed them. */
export type EntityClaimEndedBy = 'The entity' | 'Lido Nation';
/** A reviewer removes a manager with a reason the removed manager reads (spec 18 decision 12). */
export const removeManagerSchema = z.strictObject({ reason: text(5000) });
export type RemoveManager = z.infer<typeof removeManagerSchema>;
export type OwnEntityClaim = {
  id: string;
  entityId: string;
  code: string;
  name: string;
  role: string;
  email: string;
  publishedCodeUrl: string;
  note: string;
  authorised: true;
  state: EntityClaimState;
  submittedAt: string;
  emailConfirmedAt: string | null;
  reviewStartedAt: string | null;
  decidedAt: string | null;
  reason: string | null;
  endedAt: string | null;
  endedBy: EntityClaimEndedBy | null;
  /** The reviewer's reason when Lido Nation removed the manager; null when they stopped. */
  endReason: string | null;
};
/** Where a claim stands in the reviewer's queue; `submitted` claims wait for the email first. */
export type ClaimQueueState = 'waiting_for_email' | 'submitted' | 'in_review';
/** A claim as only a reviewer reads it (spec 18 section 5.1). */
export type ReviewClaim = OwnEntityClaim & {
  stakeKey: string;
  /** Null once the claim is approved or declined and has left the queue. */
  queueState: ClaimQueueState | null;
  /** When the confirmation link now valid was sent, and when it expires; null once confirmed. */
  emailLinkSentAt: string | null;
  emailLinkExpiresAt: string | null;
  /** The reviewer who pressed Start review. There is no lock between reviewers. */
  reviewStartedBy: string | null;
  entity: ReviewEntity;
};
/** One manager as the other managers see them (spec 18 section 7): never an email or stake address. */
export type EntityManagerSummary = {
  name: string;
  role: string;
  since: string;
  you: boolean;
};
/** The latest manager approved after the reader, for the "manages … with you" alert. */
export type EntitySecondManager = Omit<EntityManagerSummary, 'you'>;
type MeBase = {
  /** Another account's confirmed claim waits for a reviewer. */
  claimPending: boolean;
};
export type EntityMe =
  | (MeBase & {
      state: 'not_signed_in' | 'no_claim' | 'managed_by_another';
    })
  | (MeBase & { state: 'claim'; claim: OwnEntityClaim })
  | (MeBase & {
      state: 'manager';
      claim: OwnEntityClaim;
      managers: EntityManagerSummary[];
      /** When another account's confirmed claim was sent, if one waits; never who sent it. */
      claimWaitingSince: string | null;
      secondManager: EntitySecondManager | null;
    })
  | (MeBase & {
      state: 'no_longer_manager';
      /** When Lido Nation removed this account, and the reviewer's reason. */
      removedAt: string;
      reason: string;
    });
/** What ending a manager's claim did: whether the profile is now not claimed. */
export type EndedManager = {
  claimId: string;
  lastManager: boolean;
  managers: number;
};
