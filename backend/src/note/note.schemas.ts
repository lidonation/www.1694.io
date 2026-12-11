import { z } from 'zod';
import { numericIdString } from 'src/common/validation';

/** Caller identities (including legacy bracket keys) are stripped, never trusted. */
const positiveInt4Query = z
  .string()
  .regex(/^[1-9]\d{0,9}$/)
  .transform(Number)
  .pipe(z.number().int().max(2147483647));
export const getAllNotesQuerySchema = z
  .object({
    page: positiveInt4Query.optional(),
    currentNoteCursor: positiveInt4Query.optional(),
    request: z.enum(['before', 'after']).optional(),
  })
  .refine(
    (value) =>
      value.page === undefined ||
      (value.currentNoteCursor === undefined && value.request === undefined),
    {
      path: ['page'],
      message: 'Choose numbered or cursor paging, not both.',
    },
  );

export type GetAllNotesQuery = z.output<typeof getAllNotesQuerySchema>;

/** Route params of /notes/:id/... (id kept as a string). */
export const noteIdParamsSchema = z.object({ id: numericIdString });
