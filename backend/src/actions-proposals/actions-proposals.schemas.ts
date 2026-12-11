import { z } from 'zod';
import { pageNumber, routeId } from 'src/common/validation';

const slug = z
  .string()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  .max(120);
export const listActionsProposalsQuerySchema = z.preprocess(
  (input) => {
    if (!input || typeof input !== 'object') return input;
    const query = { ...input } as Record<string, unknown>;
    for (const key of [
      's',
      'pageSize',
      'sortBy',
      'sortOrder',
      'category',
      'committee',
      'thresholdDays',
    ])
      delete query[key];
    return query;
  },
  z
    .object({
      group: slug.optional(),
      cycle: slug.optional(),
      page: pageNumber(1),
      search: z.string().max(1000).default(''),
      sort: z
        .enum([
          'updatedAt',
          'lastModified',
          'alphabetical',
          'budget',
          'conversationRate',
          'pollYesShare',
          'pollResponses',
        ])
        .default('updatedAt'),
      order: z.enum(['asc', 'desc']).default('desc'),
      onchain: z.enum(['linked', 'not-linked']).optional(),
    })
    .catchall(z.string().max(2000)),
);
export type ListActionsProposalsQuery = z.output<
  typeof listActionsProposalsQuerySchema
>;

/** `:id` route segment (proposal id from the discussion API). */
export const actionsProposalIdParam = routeId;
