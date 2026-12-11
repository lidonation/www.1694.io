import { z } from 'zod';
import { HOME_ACTIVITY_LIMIT } from '../../types/activity';
import { TIMELINE_NOTE_PREVIEW_LENGTH } from '../../../backend/src/activity/activity.types';

export const homeActivityResponse = z.object({
  chainEpoch: z.number().int().nonnegative().nullable().optional(),
  items: z
    .array(
      z.object({
        id: z.string(),
        kind: z.enum(['vote', 'note', 'delegation']),
        cursor: z.string(),
        time: z.string(),
        timestamp: z.string(),
        epoch: z.number().int().nonnegative().nullable(),
        drep: z
          .object({ id: z.string(), name: z.string().nullable() })
          .nullable(),
        vote: z.enum(['yes', 'no', 'abstain']).optional(),
        action: z
          .object({
            id: z.string(),
            title: z.string().nullable(),
            type: z.string().nullable(),
            status: z.string().optional(),
          })
          .optional(),
        rationale: z
          .object({ url: z.string(), hash: z.string().nullable() })
          .nullable()
          .optional(),
        preview: z
          .string()
          .refine((value) => [...value].length <= TIMELINE_NOTE_PREVIEW_LENGTH)
          .optional(),
        title: z.string().optional(),
        amountAda: z.string().nullable().optional(),
        stakeAddress: z.string().optional(),
      }),
    )
    .max(HOME_ACTIVITY_LIMIT),
  nextCursor: z.string().nullable(),
  prevCursor: z.string().nullable(),
  relocated: z.boolean(),
  count: z.number().int().nonnegative(),
  updatedGroups: z.array(z.never()),
  headCursor: z.string().nullable(),
});
