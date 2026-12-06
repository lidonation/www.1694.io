import { z } from 'zod';
import { messageLocaleSchema } from '../entity-messages/entity-message.contract';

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
  'submitted' | 'in_review' | 'approved' | 'declined';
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
};
export type EntityMe = {
  state:
    'not_signed_in' | 'no_claim' | 'claim' | 'manager' | 'managed_by_another';
  claimPending: boolean;
  claim?: OwnEntityClaim;
};
