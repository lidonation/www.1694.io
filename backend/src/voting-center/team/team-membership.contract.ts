import { z } from 'zod';

export const teamCredential = z.string().min(1).max(128);
export const signerIdentity = z.strictObject({
  kind: z.enum(['drep', 'stake', 'payment']),
  identifier: z.string().min(1).max(200),
});
export type SignerIdentity = z.infer<typeof signerIdentity>;
const hex = z
  .string()
  .max(32768)
  .regex(/^(?:[0-9a-f]{2})+$/i);
export const teamProof = z.strictObject({
  id: z.uuid(),
  key: hex,
  signature: hex,
});
export type TeamProof = z.infer<typeof teamProof>;
export const teamInvitation = z.strictObject({
  stakeAddress: teamCredential,
  roles: z
    .array(z.enum(['drafter', 'approver']))
    .min(1)
    .max(2),
});
export type TeamInvitation = z.infer<typeof teamInvitation>;
export const teamInvitationId = z.uuid();
export type TeamSession = { stakeKey: string; sessionId: string };

const revision = z.number().int().min(0).max(2147483646);
const checklist = z.strictObject({
  version: z.number().int().positive(),
  actionType: z.string().min(1).max(100),
  include: z.boolean(),
  answers: z
    .record(
      z.string().regex(/^[a-z0-9][a-z0-9._-]{0,99}$/i),
      z.strictObject({
        mark: z.enum(['yes', 'no', 'unsure']).nullable(),
        comment: z.string().max(2500),
      }),
    )
    .refine((answers) => Object.keys(answers).length <= 100),
});
export const teamDraftCommand = z.discriminatedUnion('type', [
  z.strictObject({
    type: z.literal('save'),
    baseRevision: revision,
    choice: z.enum(['yes', 'no', 'abstain']),
    rationale: z.string().max(50000),
    checklist: checklist.optional(),
    confirmReset: z.boolean().optional(),
  }),
  z.strictObject({
    type: z.literal('request-approval'),
    baseRevision: revision,
  }),
  z.strictObject({ type: z.literal('approve'), baseRevision: revision }),
  z.strictObject({
    type: z.literal('request-changes'),
    baseRevision: revision,
    comment: z.string().max(1000),
  }),
]);
