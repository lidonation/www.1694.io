import { z } from 'zod';
import {
  nonBlankString,
  numericIdString,
  pageNumber,
  pageSize,
  routeId,
} from 'src/common/validation';
import {
  SOURCE_CEILING,
  SOURCE_TOO_LONG,
} from 'src/interactions/source-ceiling';

/** Query of GET /actions-proposals. Unknown keys are stripped. */
export const listActionsProposalsQuerySchema = z.object({
  page: pageNumber(1),
  pageSize: pageSize(12),
  s: z.string().optional().default(''),
  sortBy: z.string().optional(),
  sortOrder: z
    .string()
    .transform((value) => value.toLowerCase())
    .pipe(z.enum(['asc', 'desc']))
    .optional()
    .default('asc'),
  // Comma separated lists; the handler splits them.
  category: z.string().optional(),
  committee: z.string().optional(),
});
export type ListActionsProposalsQuery = z.output<
  typeof listActionsProposalsQuerySchema
>;

/**
 * Query of GET /actions-proposals/freshness. Out-of-range or non-numeric
 * values fall back in the handler, as before; only the type is checked.
 */
export const freshnessThresholdSchema = z.string().optional();

export const proposalWriteIdSchema = numericIdString.max(20);

export const proposalCommentSchema = z.object({
  data: z.object({
    bd_proposal_id: proposalWriteIdSchema,
    comment_parent_id: proposalWriteIdSchema.optional(),
    comment_text: z
      .string()
      .max(SOURCE_CEILING, SOURCE_TOO_LONG)
      .pipe(nonBlankString),
  }),
});
export type ProposalCommentInput = z.output<typeof proposalCommentSchema>;

/**
 * Body of POST /actions-proposals/poll/votes. The wrapper is required; keys
 * inside `data` are passed through untouched, other top-level keys are stripped.
 */
export const proxiedRecordSchema = z.object({
  data: z.record(z.string(), z.unknown()),
});
export type ProxiedRecordInput = z.output<typeof proxiedRecordSchema>;

/** `:id` route segment (proposal id from the discussion API). */
export const actionsProposalIdParam = routeId;
