import { bech32 } from 'bech32';
import {
  TIMELINE_DEFAULT_MIN_ITEMS,
  TIMELINE_FILTERS,
  TIMELINE_SOURCES,
  TIMELINE_MAX_MIN_ITEMS,
} from '../common/drep-timeline.types';
import {
  DREP_VOTE_FILTERS,
  DREP_VOTES_PAGE_SIZE,
  GOVERNANCE_ACTION_STATUSES,
  GOVERNANCE_ACTION_TYPES,
} from 'src/common/drep-votes.types';
import { z } from 'zod';
import {
  intLike,
  pageNumber,
  pageSize,
  positiveIntLike,
  routeId,
  stringList,
} from 'src/common/validation';

/** A filter from a shareable list URL: a value outside `values` means no filter. */
const listFilter = <const T extends readonly [string, ...string[]]>(
  values: T,
) =>
  z
    .string()
    .optional()
    .transform((value) =>
      values.includes(value) ? (value as T[number]) : undefined,
    );

/**
 * Query of GET /dreps. Filters come straight from shareable list URLs
 * (`?on_chain=…`), so an unknown value is dropped here rather than rejected,
 * and never reaches the gateway's numbered pages. Unknown keys are stripped.
 */
export const listDRepsQuerySchema = z.object({
  s: z.string().optional().default(''),
  page: pageNumber(1),
  perPage: pageSize(24),
  sort: z.string().optional(),
  includeMatch: z.literal('true').optional(),
  order: z.string().optional(),
  onChainStatus: listFilter(['active', 'inactive']),
  campaignStatus: listFilter(['claimed', 'unclaimed']),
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
  cursor: z
    .string()
    .regex(/^(0|[1-9]\d*)(?:_(?:older|newer))?$/)
    .optional(),
  filterValues: stringList
    .transform((values) => values.flatMap((value) => value.split(',')))
    .pipe(z.array(z.enum(TIMELINE_FILTERS)))
    .optional(),
  minItems: intLike
    .pipe(z.number().int().min(1))
    .transform((value) => Math.min(value, TIMELINE_MAX_MIN_ITEMS))
    .default(TIMELINE_DEFAULT_MIN_ITEMS),
  loadDirection: z.enum(['older', 'newer']).default('older'),
  sources: z.enum(TIMELINE_SOURCES).optional(),
  throughEpoch: intLike.pipe(z.number().int().min(0)).optional(),
});
export type DRepActivityQuery = z.output<typeof drepActivityQuerySchema>;

/** Query of GET /dreps/:voterId/delegators. */
export const delegatorsQuerySchema = z.object({
  after: z
    .string()
    .regex(/^[A-Za-z0-9._~-]{1,1024}$/)
    .optional(),
  order: z.enum(['asc', 'desc']).default('desc'),
  limit: pageSize(24),
});
export type DelegatorsQuery = z.output<typeof delegatorsQuerySchema>;

/** Query of GET /dreps/:voterId/gov-actions-votes. */
export const govActionsVotesQuerySchema = z.object({
  page: pageNumber(1),
  perPage: pageSize(DREP_VOTES_PAGE_SIZE),
  vote: z.enum(DREP_VOTE_FILTERS).optional(),
  actionType: z.enum(GOVERNANCE_ACTION_TYPES).optional(),
  status: z.enum(GOVERNANCE_ACTION_STATUSES).optional(),
});
export type PageQuery = z.output<typeof govActionsVotesQuerySchema>;

/** Canonical CIP-129 governance-action ID: transaction hash and minimal one- or two-byte index. */
export const govActionsVotesLocateQuerySchema = z.object({
  actionId: z
    .string()
    .max(72)
    .refine((value) => {
      try {
        const decoded = bech32.decode(value);
        const bytes = bech32.fromWords(decoded.words);
        return (
          decoded.prefix === 'gov_action' &&
          (bytes.length === 33 || (bytes.length === 34 && bytes[32] !== 0)) &&
          bech32.encode(decoded.prefix, decoded.words) === value
        );
      } catch {
        return false;
      }
    }, 'Expected a canonical gov_action1 identifier'),
});
export type VotesLocateQuery = z.output<
  typeof govActionsVotesLocateQuerySchema
>;

/** `:voterId` / `:stakeKey` route segment. */
export const voterIdParam = routeId;

/** `:id` route segment of /dreps/:id/... (numeric database id). */
export const drepIdParam = positiveIntLike;

export const voteRationaleQuerySchema = z.object({
  url: z.string().min(1).max(128),
  hash: z
    .string()
    .regex(/^[0-9a-fA-F]{64}$/)
    .transform((hash) => hash.toLowerCase()),
});
export type VoteRationaleQuery = z.output<typeof voteRationaleQuerySchema>;
