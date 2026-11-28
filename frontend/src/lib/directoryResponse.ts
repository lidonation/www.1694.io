import { z } from 'zod';

export const directoryResponse = z
  .object({
    data: z.array(
      z
        .object({ view: z.string(), given_name: z.string().nullish() })
        .passthrough(),
    ),
    totalItems: z.number().int().nonnegative(),
    currentPage: z.number().int().positive(),
    totalPages: z.number().int().nonnegative(),
  })
  .passthrough();
