import { z } from 'zod';
import { nonNegativeIntLike, numericIdString } from 'src/common/validation';

const stakeKey = z.string().min(1).optional();

/**
 * Query of GET /notes/all.
 *
 * The frontend sends `stakeKeys` as an object, which axios serialises as
 * `stakeKeys[stakeKey]=…&stakeKeys[stakeKeyBech32]=…`. Express 5's default
 * (simple) query parser keeps those as flat keys, so both the nested and the
 * flat form are accepted and normalised to `stakeKeys: { … }`.
 * Other keys are stripped.
 */
export const getAllNotesQuerySchema = z
  .object({
    stakeKeys: z.object({ stakeKey, stakeKeyBech32: stakeKey }).optional(),
    'stakeKeys[stakeKey]': stakeKey,
    'stakeKeys[stakeKeyBech32]': stakeKey,
    currentNoteCursor: nonNegativeIntLike.optional(),
    request: z.string().optional(),
  })
  .transform((query) => {
    const stakeKeys = {
      stakeKey: query.stakeKeys?.stakeKey ?? query['stakeKeys[stakeKey]'],
      stakeKeyBech32:
        query.stakeKeys?.stakeKeyBech32 ?? query['stakeKeys[stakeKeyBech32]'],
    };
    return {
      stakeKeys:
        stakeKeys.stakeKey || stakeKeys.stakeKeyBech32 ? stakeKeys : undefined,
      currentNoteCursor: query.currentNoteCursor,
      request: query.request,
    };
  });

export type GetAllNotesQuery = z.output<typeof getAllNotesQuerySchema>;

/** Route params of /notes/:id/... (id kept as a string). */
export const noteIdParamsSchema = z.object({ id: numericIdString });
