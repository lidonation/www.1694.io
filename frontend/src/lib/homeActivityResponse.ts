import { z } from 'zod';
import { HOME_ACTIVITY_LIMIT } from '../../types/activity';
import {
  ACTIVITY_KINDS,
  ACTIVITY_TREASURY_EVENTS,
  TIMELINE_NOTE_PREVIEW_LENGTH,
} from '../../../backend/src/activity/activity.types';

export const homeActivityResponse = z.object({
  chainEpoch: z.number().int().nonnegative().nullable().optional(),
  items: z
    .array(
      z.object({
        id: z.string(),
        // One kind that is not listed would cost the page its whole feed.
        kind: z.enum(ACTIVITY_KINDS).exclude(['delegation_group']),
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
        donationLovelace: z.string().optional(),
        poll: z
          .object({
            txHash: z.string(),
            index: z.number().int().nonnegative(),
            title: z.string(),
          })
          .optional(),
        ballot: z
          .object({
            id: z.string(),
            title: z.string(),
            href: z.string(),
            voted: z.number().int().nonnegative(),
            total: z.number().int().nonnegative(),
          })
          .optional(),
        treasury: z
          .object({
            event: z.enum(ACTIVITY_TREASURY_EVENTS),
            txHash: z.string(),
            amounts: z
              .array(z.object({ asset: z.string(), amount: z.string() }))
              .nullable(),
            unknownTokens: z.number().int().positive().optional(),
            unavailable: z.enum(['unbalanced', 'not-read']).optional(),
            milestones: z.number().int().positive().optional(),
            sources: z.array(
              z.object({
                name: z.string().nullable(),
                actions: z.array(z.string()),
              }),
            ),
          })
          .optional(),
        beforeGovernance: z
          .discriminatedUnion('event', [
            z.object({
              event: z.literal('transfer'),
              id: z.string(),
              epoch: z.number().int().nonnegative(),
              lovelace: z.string(),
              purpose: z.string().nullable(),
              transactions: z.array(z.string()),
            }),
            z.object({ event: z.literal('certificates_ended') }),
          ])
          .optional(),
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
