import { z } from 'zod';
const amount = z
  .string()
  .regex(/^\d+(\.\d+)?$/)
  .nullable();
export const pollEligibilitySchema = z.object({
  canComment: z.boolean(),
  canRespond: z.boolean(),
  canChange: z.boolean(),
  canWithdraw: z.boolean(),
  reason: z
    .enum([
      'signed_out',
      'not_a_drep',
      'govtool_sign_in_needed',
      'poll_closed',
      'already_responded',
      'unavailable',
    ])
    .nullable(),
  reasonText: z.string().nullable(),
  drepId: z.string().nullable(),
  drepName: z.string().nullable(),
  votingPowerAda: amount,
  response: z
    .object({
      id: z.string(),
      vote_result: z.boolean(),
      withdrawn: z.boolean().optional(),
      createdAt: z.string().nullable().optional(),
      updatedAt: z.string().nullable().optional(),
    })
    .nullable(),
  network: z.enum(['mainnet', 'preview', 'preprod']).nullable(),
  publishedTo: z.literal('GovTool'),
  pollId: z
    .string()
    .regex(/^[1-9]\d{0,14}$/)
    .nullable(),
  signing: z
    .object({ stakeKey: z.string(), drepId: z.string().nullable() })
    .nullable()
    .optional(),
});
export type PollEligibility = z.infer<typeof pollEligibilitySchema>;
export type PollSigningProgress = 'stake' | 'drep';
export type PollDialogState =
  | 'withdraw'
  | 'withdrawing'
  | 'withdrawn'
  | 'review'
  | 'waiting'
  | 'publishing'
  | 'published'
  | 'not-published'
  | 'declined'
  | 'ended'
  | 'closed';
export type PollFailure =
  'not-published' | 'declined' | 'ended' | 'closed' | 'uncertain' | 'changed';
export class PollResponseError extends Error {
  constructor(public readonly outcome: PollFailure) {
    super(outcome);
  }
}
