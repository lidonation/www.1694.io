import { z } from 'zod';
import { directoryResponse } from './directoryResponse';

const match = z.object({
  matchedActions: z.number().int().nonnegative(),
  sharedActions: z.number().int().nonnegative(),
  percentage: z.number().min(0).max(100).nullable(),
});

export const directoryMatchResponse = directoryResponse.extend({
  matchEligible: z.literal(true).optional(),
  data: z.array(
    directoryResponse.shape.data.element.extend({ match: match.nullish() }),
  ),
});

export type DirectoryMatch = z.infer<typeof match>;
