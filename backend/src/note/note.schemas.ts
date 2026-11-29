import { z } from 'zod';
import { nonNegativeIntLike, numericIdString } from 'src/common/validation';

/** Caller identities (including legacy bracket keys) are stripped, never trusted. */
export const getAllNotesQuerySchema = z.object({
  currentNoteCursor: nonNegativeIntLike.optional(),
  request: z.enum(['before', 'after']).optional(),
});

export type GetAllNotesQuery = z.output<typeof getAllNotesQuerySchema>;

/** Route params of /notes/:id/... (id kept as a string). */
export const noteIdParamsSchema = z.object({ id: numericIdString });
