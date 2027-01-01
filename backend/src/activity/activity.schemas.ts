import type { ActivityFigures } from './activity.types';
export type { ActivityFigures } from './activity.types';
import { z } from 'zod';
import { createHash } from 'node:crypto';
import { GOVERNANCE_ACTION_TYPES } from '../common/drep-votes.types';
import { intLike } from 'src/common/validation';
import {
  ACTIVITY_CATEGORIES,
  ACTIVITY_KINDS,
  ACTIVITY_LIMIT,
  ACTIVITY_TREASURY_EVENTS,
  TIMELINE_NOTE_PREVIEW_LENGTH,
} from './activity.types';
import { decodeActivityCursor } from './activity.cursor';

const cursor = z
  .string()
  .max(768)
  .refine((value) => {
    try {
      decodeActivityCursor(value);
      return true;
    } catch {
      return false;
    }
  }, 'Malformed activity cursor');
const amount = z
  .string()
  .max(24)
  .regex(/^\d{1,16}(\.\d{1,6})?$/)
  .transform((value) => {
    const [whole, fraction = ''] = value.split('.');
    return (
      BigInt(whole) * 1_000_000n +
      BigInt(fraction.padEnd(6, '0'))
    ).toString();
  });
const base = z.object({
  category: z
    .string()
    .max(16)
    .transform((value) => [...new Set(value.split(','))].sort())
    .pipe(z.array(z.enum(ACTIVITY_CATEGORIES)).min(1))
    .optional(),
  type: z.enum(GOVERNANCE_ACTION_TYPES).optional(),
  drep: z.string().min(1).max(128).optional(),
  action: z.string().min(1).max(128).optional(),
  limit: intLike
    .pipe(z.number().int().min(1))
    .transform((value) => Math.min(value, ACTIVITY_LIMIT))
    .default(7),
  minDelegationAda: amount.optional(),
  groupSmallDelegations: z
    .enum(['true', 'false'])
    .transform((value) => value === 'true')
    .default(false),
  loadDirection: z.enum(['older', 'newer']).default('older'),
  cursor: z.preprocess(
    (value) => (value === '' ? undefined : value),
    cursor.optional(),
  ),
  at: cursor.optional(),
});
export const activityQuerySchema = base.refine(
  (value) => !(value.at && value.cursor),
  { path: ['at'], message: 'Use at or cursor, not both' },
);
export const activityHeadSchema = base
  .extend({ cursor })
  .refine((value) => !value.at, {
    path: ['at'],
    message: 'Head does not accept at',
  });
export type ActivityQuery = z.output<typeof activityQuerySchema>;
export function activityScope(query: ActivityQuery): string {
  const baseScope = `${query.groupSmallDelegations ? 'grouped' : 'raw'}:${query.minDelegationAda ?? 'all'}`;
  const category =
    query.category?.length === ACTIVITY_CATEGORIES.length
      ? undefined
      : query.category;
  if (!category && !query.type && !query.drep && !query.action)
    return baseScope;
  return `${baseScope}:${createHash('sha256')
    .update(
      JSON.stringify([
        category ?? null,
        query.type ?? null,
        query.drep ?? null,
        query.action ?? null,
      ]),
    )
    .digest('hex')}`;
}

export const activityItemSchema = z.object({
  time: z.string(),
  kind: z.enum(ACTIVITY_KINDS),
  id: z.string(),
  cursor: z.string(),
  timestamp: z.string(),
  epoch: z.number().int().nullable(),
  drep: z.object({ id: z.string(), name: z.string().nullable() }).nullable(),
  vote: z.enum(['yes', 'no', 'abstain']).optional(),
  poll: z
    .object({
      txHash: z.string().regex(/^[0-9a-f]{64}$/),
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
      txHash: z.string().regex(/^[0-9a-f]{64}$/),
      amounts: z
        .array(
          z.object({
            asset: z.string(),
            amount: z.string().regex(/^\d+(\.\d+)?$/),
          }),
        )
        .nullable(),
      unknownTokens: z.number().int().positive().optional(),
      unavailable: z.enum(['unbalanced', 'not-read']).optional(),
      milestones: z.number().int().positive().optional(),
      sources: z.array(
        z.object({ name: z.string().nullable(), actions: z.array(z.string()) }),
      ),
    })
    .refine(
      ({ amounts, unavailable }) => (amounts === null) === !!unavailable,
      'Missing amounts need a reason',
    )
    .optional(),
  beforeGovernance: z
    .discriminatedUnion('event', [
      z.object({
        event: z.literal('transfer'),
        id: z.string().regex(/^mir-treasury-\d+-transfer$/),
        epoch: z.number().int().nonnegative(),
        lovelace: z.string().regex(/^[1-9]\d{0,19}$/),
        purpose: z.string().nullable(),
        transactions: z.array(z.string().regex(/^[0-9a-f]{64}$/)).min(1),
      }),
      z.object({ event: z.literal('certificates_ended') }),
    ])
    .optional(),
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
    .refine(
      (value) => [...value].length <= TIMELINE_NOTE_PREVIEW_LENGTH,
      'Note preview is too long',
    )
    .optional(),
  title: z.string().optional(),
  amountAda: z.string().nullable().optional(),
  donationLovelace: z
    .string()
    .regex(/^[1-9]\d{0,19}$/)
    .optional(),
  stakeAddress: z.string().optional(),
  count: z.number().int().optional(),
  day: z.string().optional(),
  drepCount: z.number().int().nonnegative().optional(),
});
/** Whole-epoch figures, never a count of the loaded or filtered feed. */
export const activityFiguresSchema = z
  .object({
    epoch: z.number().int().nonnegative(),
    sourceUpdatedAt: z.string().datetime().nullable(),
    votes: z
      .object({
        total: z.number().int().nonnegative(),
        // Unknown (null) when the source counts votes but not their choices.
        yes: z.number().int().nonnegative().nullable(),
        no: z.number().int().nonnegative().nullable(),
        abstain: z.number().int().nonnegative().nullable(),
      })
      .refine(
        ({ total, yes, no, abstain }) =>
          yes === null || no === null || abstain === null
            ? yes === null && no === null && abstain === null
            : total === yes + no + abstain,
        'Vote choices must all be known and sum to total, or all be unknown',
      ),
    delegations: z
      .object({
        count: z.number().int().nonnegative(),
        /** Unknown until the gateway serves per-DRep delegation figures. */
        dreps: z.number().int().nonnegative().nullable(),
        lovelace: z
          .string()
          .regex(/^(0|[1-9]\d*)$/)
          .nullable(),
      })
      .refine(
        (value) => value.dreps === null || value.dreps <= value.count,
        'DReps cannot exceed delegations',
      ),
    notes: z
      .object({
        count: z.number().int().nonnegative(),
        dreps: z.number().int().nonnegative(),
      })
      .refine(
        (value) => value.dreps <= value.count,
        'DReps cannot exceed notes',
      ),
  })
  .transform((figures): ActivityFigures => ({
    ...figures,
    sourceUpdatedAt: figures.sourceUpdatedAt ?? null,
    votes: {
      total: figures.votes.total,
      yes: figures.votes.yes ?? null,
      no: figures.votes.no ?? null,
      abstain: figures.votes.abstain ?? null,
    },
    delegations: {
      count: figures.delegations.count,
      dreps: figures.delegations.dreps ?? null,
      lovelace: figures.delegations.lovelace ?? null,
    },
  }));

/** Response contract; the PostgreSQL E2E suite parses every page it reads. */
export const activityPageSchema = z.object({
  figures: activityFiguresSchema.optional(),
  epochs: z
    .array(
      z.object({
        epoch: z.number().int(),
        start: z.string().datetime(),
        end: z.string().datetime(),
        count: z.number().int().nonnegative(),
      }),
    )
    .optional(),
  items: z.array(activityItemSchema),
  chainEpoch: z.number().int().nonnegative().nullable().optional(),
  nextCursor: z.string().nullable(),
  prevCursor: z.string().nullable(),
  relocated: z.boolean(),
  count: z.number().int().nonnegative(),
  updatedGroups: z.array(activityItemSchema),
  headCursor: z.string().nullable(),
  unavailable: z.array(z.literal('delegations')).optional(),
});

export const activityGroupDaySchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => {
    const date = new Date(value);
    return (
      !value.startsWith('0000-') &&
      Number.isFinite(date.getTime()) &&
      date.toISOString().slice(0, 10) === value
    );
  }, 'Invalid UTC day');
export const activityGroupQuerySchema = base.pick({
  limit: true,
  cursor: true,
  drep: true,
  minDelegationAda: true,
});
export type ActivityGroupQuery = z.output<typeof activityGroupQuerySchema>;
