import { z } from 'zod';
import { voteDraftRequest } from './drep-vote.contract';
import { actionRef } from '../action-surveys/action-surveys.contract';

export const ballotChoice = voteDraftRequest
  .pick({ choice: true, rationale: true })
  .extend({ includeSurvey: z.boolean(), inBallot: z.boolean() });
export const ballotAction = actionRef;
/** Measured in UTF-16 code units, the same limit as a published rationale. */
export const RATIONALE_DRAFT_MAX = 10_000;
// 32 answers of 2,000 code units, each at most 6 bytes once escaped in JSON, fit the column's 512 KiB check.
const CHECKLIST_ANSWERS_MAX = 32;
const CHECKLIST_COMMENT_MAX = 2_000;
/** The Voting Center's constitution checklist draft, kept next to the draft text. */
export const rationaleChecklist = z.strictObject({
  version: z.number().int().positive(),
  actionType: z.enum([
    'treasury-withdrawal',
    'parameter-change',
    'hard-fork',
    'committee-update',
    'new-constitution',
    'no-confidence',
    'info',
  ]),
  include: z.boolean(),
  answers: z
    .record(
      z.string().regex(/^[a-z][a-z.-]{0,99}$/),
      z.strictObject({
        mark: z.enum(['yes', 'no', 'unsure']).nullable(),
        comment: z.string().max(CHECKLIST_COMMENT_MAX),
      }),
    )
    .refine((answers) => Object.keys(answers).length <= CHECKLIST_ANSWERS_MAX),
});
export type RationaleChecklist = z.infer<typeof rationaleChecklist>;
/** Leaving `checklist` out keeps the stored checklist; `null` clears it. */
export const rationaleDraftRequest = z
  .object({
    text: z.string().max(RATIONALE_DRAFT_MAX),
    checklist: rationaleChecklist.nullable().optional(),
  })
  .strict();
export type RationaleDraftRequest = z.infer<typeof rationaleDraftRequest>;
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
  rationaleChecklist: RationaleChecklist | null;
  removedReason: 'closed' | 'enacted' | 'dropped' | 'draft_deleted' | null;
};
