import { z } from 'zod';
import { voteDraftRequest } from './drep-vote.contract';
import { actionRef } from '../action-surveys/action-surveys.contract';

export const ballotChoice = voteDraftRequest
  .pick({ choice: true, rationale: true })
  .extend({ includeSurvey: z.boolean(), inBallot: z.boolean() });
export const ballotAction = actionRef;
/** Measured in UTF-16 code units, the same limit as a published rationale. */
export const RATIONALE_DRAFT_MAX = 10_000;
export const rationaleDraftRequest = z
  .object({ text: z.string().max(RATIONALE_DRAFT_MAX) })
  .strict();
export const rationaleAttachment = z.strictObject({
  text: z
    .string()
    .max(RATIONALE_DRAFT_MAX)
    .refine((text) => Boolean(text.trim())),
  rationale: ballotChoice.shape.rationale.unwrap(),
});
export type RationaleAttachment = z.infer<typeof rationaleAttachment>;
export type BallotChoice = z.infer<typeof ballotChoice>;
export type BallotIdentity = { credential: string; role: string };
export type BallotEntry = BallotChoice & {
  action: string;
  rationaleDraft: string | null;
  removedReason: 'closed' | 'enacted' | 'dropped' | 'draft_deleted' | null;
};
