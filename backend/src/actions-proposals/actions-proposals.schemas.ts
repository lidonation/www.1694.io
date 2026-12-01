import { z } from 'zod';
import { pageNumber, pageSize, routeId } from 'src/common/validation';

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

/** `:id` route segment (proposal id from the discussion API). */
export const actionsProposalIdParam = routeId;
