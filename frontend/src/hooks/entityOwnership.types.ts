import { z } from 'zod';

// Keep only the private fields used by the band, never a public profile field.
const claimSchema = z.object({
  id: z.uuid(),
  state: z.enum(['submitted', 'in_review', 'approved', 'declined']),
  submittedAt: z.iso.datetime({ offset: true }),
  reviewStartedAt: z.iso.datetime({ offset: true }).nullable(),
  decidedAt: z.iso.datetime({ offset: true }).nullable(),
  email: z.email(),
  reason: z.string().nullable(),
});
export const entityMeSchema = z
  .object({
    state: z.enum([
      'not_signed_in',
      'no_claim',
      'claim',
      'manager',
      'managed_by_another',
      // A manager Lido Nation removed; read as a visitor until #620 draws its band.
      'no_longer_manager',
    ]),
    claimPending: z.boolean(),
    claim: claimSchema.optional(),
  })
  .superRefine((value, ctx) => {
    const claim = value.claim;
    if (
      (value.state === 'manager' && claim?.state !== 'approved') ||
      (value.state === 'claim' && (!claim || claim.state === 'approved')) ||
      (!['manager', 'claim'].includes(value.state) && claim)
    )
      ctx.addIssue({ code: 'custom', message: 'Inconsistent entity access' });
    if (
      claim &&
      ((claim.state === 'in_review' && !claim.reviewStartedAt) ||
        (['approved', 'declined'].includes(claim.state) && !claim.decidedAt) ||
        (claim.state === 'declined' && !claim.reason?.trim()))
    )
      ctx.addIssue({ code: 'custom', message: 'Incomplete claim decision' });
  });
export type EntityMe = z.infer<typeof entityMeSchema>;
export type EntityOwnershipState =
  | 'visitor'
  | 'pending'
  | 'hidden'
  | 'checking'
  | 'not-manager'
  | 'unavailable'
  | 'submitted'
  | 'in_review'
  | 'approved'
  | 'declined';
export interface EntityOwnership {
  state: EntityOwnershipState;
  isManager: boolean;
  address: string;
  claim?: EntityMe['claim'];
  retry: () => unknown;
}
