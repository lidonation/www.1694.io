import { z } from 'zod';
import {
  PayloadTooLargeException,
  type ArgumentMetadata,
} from '@nestjs/common';
import { ZodValidationPipe } from '../common/validation';
import {
  SOURCE_CEILING,
  SOURCE_TOO_LONG,
} from '../interactions/source-ceiling';

export const budgetId = z
  .union([
    z.string().regex(/^[1-9]\d{0,14}$/),
    z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  ])
  .transform(String);
export const budgetCommentSchema = z.object({
  data: z.object({
    comment_text: z
      .string()
      .refine((s) => s.trim().length > 0, 'Write a comment before sending.'),
    comment_parent_id: budgetId.optional(),
  }),
});
export const budgetVoteSchema = z.object({
  data: z.object({ bd_poll_id: budgetId, vote_result: z.boolean() }),
});
export const budgetChangeSchema = z.object({
  data: z.object({ vote_result: z.boolean() }),
});
export type BudgetCommentInput = z.output<typeof budgetCommentSchema>;
export type BudgetVoteInput = z.output<typeof budgetVoteSchema>;
export type BudgetChangeInput = z.output<typeof budgetChangeSchema>;
export class BudgetCommentPipe extends ZodValidationPipe<
  typeof budgetCommentSchema
> {
  constructor() {
    super(budgetCommentSchema);
  }
  transform(value: unknown, metadata?: ArgumentMetadata) {
    if (
      value &&
      typeof value === 'object' &&
      'data' in value &&
      value.data &&
      typeof value.data === 'object' &&
      'comment_text' in value.data &&
      typeof value.data.comment_text === 'string' &&
      value.data.comment_text.length > SOURCE_CEILING
    )
      throw new PayloadTooLargeException(SOURCE_TOO_LONG);
    return super.transform(value, metadata);
  }
}
