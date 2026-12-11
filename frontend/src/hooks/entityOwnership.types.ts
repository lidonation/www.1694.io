import { z } from 'zod';

const instant = z.iso.datetime({ offset: true });
// Keep only the private fields used by the band, never a public profile field.
const claimSchema = z.object({
  id: z.uuid(),
  state: z.enum(['submitted', 'in_review', 'approved', 'declined']),
  submittedAt: instant,
  reviewStartedAt: instant.nullable(),
  decidedAt: instant.nullable(),
  email: z.email(),
  reason: z.string().nullable(),
});
// One manager as another manager reads them: never an email or stake address.
const managerSchema = z.object({
  name: z.string().min(1),
  role: z.string().min(1),
  since: instant,
  you: z.boolean(),
});
export type EntityManagerSummary = z.infer<typeof managerSchema>;
const secondManagerSchema = managerSchema.omit({ you: true });
export type EntitySecondManager = z.infer<typeof secondManagerSchema>;
export const entityMeSchema = z
  .object({
    state: z.enum([
      'not_signed_in',
      'no_claim',
      'claim',
      'manager',
      'managed_by_another',
      'no_longer_manager',
    ]),
    claimPending: z.boolean(),
    claim: claimSchema.optional(),
    // For a manager: who manages, and that another account's claim waits (its date only).
    managers: z.array(managerSchema).optional(),
    claimWaitingSince: instant.nullable().optional(),
    secondManager: secondManagerSchema.nullable().optional(),
    // For a manager Lido Nation removed: when, and the reviewer's reason.
    removedAt: instant.optional(),
    reason: z.string().optional(),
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
      value.state === 'manager' &&
      (value.managers?.filter((manager) => manager.you).length !== 1 ||
        value.claimWaitingSince === undefined ||
        value.secondManager === undefined)
    )
      ctx.addIssue({ code: 'custom', message: 'Incomplete managers' });
    if (
      value.state === 'no_longer_manager' &&
      (!value.removedAt || !value.reason?.trim())
    )
      ctx.addIssue({ code: 'custom', message: 'Incomplete removal' });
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
/** What a manager is told of the other managers (spec 18 section 7). */
export interface EntityManagement {
  managers: EntityManagerSummary[];
  claimWaitingSince: string | null;
  secondManager: EntitySecondManager | null;
}
export interface EntityOwnership {
  state: EntityOwnershipState;
  isManager: boolean;
  address: string;
  claim?: EntityMe['claim'];
  /** Only while the server says this account manages the profile. */
  management?: EntityManagement;
  /** Lido Nation removed this account as a manager. */
  removed?: { at: string; reason: string };
  retry: () => unknown;
}
/** What stopping managing did: whether the profile is now not claimed. */
export const endedManagerSchema = z.object({
  claimId: z.uuid(),
  lastManager: z.boolean(),
  managers: z.number().int().nonnegative(),
});
