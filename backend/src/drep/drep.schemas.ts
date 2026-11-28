import { z } from 'zod';
import {
  intLike,
  lenientQuery,
  nonNegativeIntLike,
  pageNumber,
  pageSize,
  positiveIntLike,
  routeId,
  stringList,
} from 'src/common/validation';

/**
 * Query of GET /dreps. Filters stay free strings: they come straight from
 * shareable list URLs (`?on_chain=…`) and unknown values are ignored
 * downstream, as before. Unknown keys are stripped.
 */
export const listDRepsQuerySchema = z.object({
  s: z.string().optional().default(''),
  page: pageNumber(1),
  perPage: pageSize(24),
  sort: z.string().optional(),
  order: z.string().optional(),
  onChainStatus: z.string().optional(),
  campaignStatus: z.string().optional(),
  // Kept as a string: the handler applies Boolean(), so any non-empty value
  // (including "false") means "include retired", exactly as before.
  includeRetired: z.string().optional(),
  type: z.string().optional(),
});
export type ListDRepsQuery = z.output<typeof listDRepsQuerySchema>;

/** Query of GET /dreps/verify-ownership. */
export const verifyOwnershipQuerySchema = z.object({
  voterId: routeId,
  drepId: routeId,
});

/** Query of GET /dreps/media. */
export const mediaQuerySchema = z.object({
  assetUrl: z.string().min(1),
});

/**
 * Query of GET /dreps/:voterId/activity. Unknown keys are stripped. The
 * frontend writes absent params as the literal `undefined`, which counts as
 * absent here.
 */
export const drepActivityQuerySchema = z.object({
  stakeKey: lenientQuery(z.string().min(1).optional()),
  stakeKeyBech32: lenientQuery(z.string().min(1).optional()),
  cursor: lenientQuery(z.string().optional()),
  endTimeCursor: lenientQuery(nonNegativeIntLike.optional()),
  startTimeCursor: lenientQuery(nonNegativeIntLike.optional()),
  filterValues: lenientQuery(stringList.optional()),
  minItems: lenientQuery(
    intLike.pipe(z.number().int().min(1).max(100)).default(10),
  ),
  recursionDepth: lenientQuery(nonNegativeIntLike.default(0)),
  maxRecursionDepth: lenientQuery(
    intLike.pipe(z.number().int().min(0).max(5)).default(3),
  ),
  loadDirection: lenientQuery(z.enum(['older', 'newer']).default('older')),
});
export type DRepActivityQuery = z.output<typeof drepActivityQuerySchema>;

/** Query of GET /dreps/:voterId/delegators. */
export const delegatorsQuerySchema = z.object({
  page: pageNumber(1),
  perPage: pageSize(24),
  sort: z.string().optional(),
  order: z.string().optional(),
});
export type DelegatorsQuery = z.output<typeof delegatorsQuerySchema>;

/** Query of GET /dreps/:voterId/gov-actions-votes. */
export const govActionsVotesQuerySchema = z.object({
  page: pageNumber(1),
  perPage: pageSize(5),
  vote: z.enum(['yes', 'no', 'abstain', 'did_not_vote']).optional(),
  actionType: z
    .enum([
      'hard_fork_initiation',
      'new_committee',
      'new_constitution',
      'info_action',
      'no_confidence',
      'parameter_change',
      'treasury_withdrawals',
    ])
    .optional(),
  status: z
    .enum([
      'voting_open',
      'ratified',
      'enacted',
      'expired',
      'dropped',
      'unknown',
    ])
    .optional(),
});
export type PageQuery = z.output<typeof govActionsVotesQuerySchema>;

/** `:voterId` / `:stakeKey` route segment. */
export const voterIdParam = routeId;

/** `:id` route segment of /dreps/:id/... (numeric database id). */
export const drepIdParam = positiveIntLike;

export const voteRationaleQuerySchema = z.object({
  url: z.string().min(1).max(128),
  hash: z.string().regex(/^[0-9a-fA-F]{64}$/),
});
export type VoteRationaleQuery = z.output<typeof voteRationaleQuerySchema>;
