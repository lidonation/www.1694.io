import { z } from 'zod';
import { resolveActionId } from '../governance/action-id';
import { surveyIndex, surveyTx } from './surveys-read.contract';

export const surveyAnchorReference = z.object({
  tx: surveyTx,
  index: surveyIndex,
});
export const anchorCheckInput = z.strictObject({
  url: z.string().trim().min(1).max(2048),
  hash: z
    .string()
    .regex(/^[0-9a-f]{64}$/i)
    .transform((hash) => hash.toLowerCase())
    .optional(),
  actionId: z
    .string()
    .trim()
    .min(1)
    .max(128)
    .transform((input, ctx) => {
      try {
        return resolveActionId(input);
      } catch {
        ctx.addIssue({
          code: 'custom',
          message: 'Invalid governance action ID',
        });
        return z.NEVER;
      }
    })
    .optional(),
});
export type AnchorCheckInput = z.infer<typeof anchorCheckInput>;

export type AnchorCheckLine =
  | { status: 'pass' }
  | { status: 'not_yet'; message: string }
  | {
      status: 'fail';
      reason:
        | 'anchor_unavailable'
        | 'hash_mismatch'
        | 'invalid_context'
        | 'malformed_link'
        | 'unsupported_version'
        | 'survey_not_found'
        | 'survey_invalid'
        | 'action_not_found'
        | 'end_epoch_mismatch';
      message: string;
    };

export interface AnchorCheckResult {
  hash: AnchorCheckLine;
  context: AnchorCheckLine;
  kind: AnchorCheckLine;
  survey: AnchorCheckLine;
  surveyIndex: AnchorCheckLine;
  endEpoch: AnchorCheckLine;
}
