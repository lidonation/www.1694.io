import { z } from 'zod';

export const claimCodeSchema = z.object({
  code: z.string().regex(/^1694-claim-[A-Z2-9]{4}-[A-Z2-9]{4}$/),
  expiresAt: z.iso.datetime({ offset: true }),
});
export const claimInputSchema = (domain: string | null) =>
  z
    .object({
      code: claimCodeSchema.shape.code,
      name: z.string().trim().min(1).max(200),
      role: z.string().trim().min(1).max(200),
      email: z.email().max(254),
      publishedCodeUrl: z
        .url()
        .max(2000)
        .refine((value) => {
          try {
            const url = new URL(value);
            return url.protocol === 'https:' && !url.username && !url.password;
          } catch {
            return false;
          }
        }),
      note: z.string().trim().max(5000),
      authorised: z.literal(true),
    })
    .superRefine((value, ctx) => {
      if (domain && value.email.split('@')[1]?.toLowerCase() !== domain)
        ctx.addIssue({ code: 'custom', path: ['email'], message: 'domain' });
      if (!domain && !value.note.trim())
        ctx.addIssue({
          code: 'custom',
          path: ['note'],
          message: 'explanation',
        });
    });
export type ClaimInput = z.infer<ReturnType<typeof claimInputSchema>>;
export const ownClaimSchema = z.object({
  id: z.uuid(),
  entityId: z.string(),
  code: claimCodeSchema.shape.code,
  name: z.string(),
  role: z.string(),
  email: z.email(),
  publishedCodeUrl: z.string(),
  note: z.string(),
  authorised: z.literal(true),
  state: z.enum(['submitted', 'in_review', 'approved', 'declined']),
  submittedAt: z.iso.datetime({ offset: true }),
  emailConfirmedAt: z.iso.datetime({ offset: true }).nullable(),
  reviewStartedAt: z.iso.datetime({ offset: true }).nullable(),
  decidedAt: z.iso.datetime({ offset: true }).nullable(),
  reason: z.string().nullable(),
});
export type OwnClaim = z.infer<typeof ownClaimSchema>;
export function claimDomain(website?: string) {
  try {
    return website
      ? new URL(website).hostname.toLowerCase().replace(/^www\./, '')
      : null;
  } catch {
    return null;
  }
}
export function claimConfirmationFragment(fragment: string) {
  const params = new URLSearchParams(fragment.replace(/^#/, ''));
  if (
    params.getAll('claimId').length !== 1 ||
    params.getAll('token').length !== 1
  )
    return null;
  const parsed = z
    .object({ id: z.uuid(), token: z.string().regex(/^[a-f0-9]{64}$/) })
    .safeParse({ id: params.get('claimId'), token: params.get('token') });
  return parsed.success ? parsed.data : null;
}
