import { z } from 'zod';
import { isEntitySlug } from '@/lib/entityRoutes';
import {
  isReviewId,
  readReview,
  ReviewError,
  reviewPageSchema,
  reviewPageSize,
  reviewRequest,
} from './reviewer';

const instanceId = z.string().regex(/^[a-f0-9]{56}$/);
const lovelace = z.string().regex(/^\d+$/);
const match = z.object({
  tracking: z.enum(['project', 'contract', 'wallet']),
  instanceId: instanceId.nullable(),
  projectId: z.string().nullable(),
  vendorName: z.string().nullable(),
  // The history holds decisions older than the vendor's own review (#940).
  vendorSlug: z.string().refine(isEntitySlug).nullable().default(null),
  vendorEvidence: z.string().nullable().default(null),
  /** Null while the vendor is only suggested, or nobody has looked. */
  vendorReviewer: z.string().nullable().default(null),
  vendorReviewedOn: z.string().nullable().default(null),
  evidence: z.string(),
  reviewer: z.string().nullable(),
  reviewedOn: z.string().nullable(),
});
/** One project, contract or wallet a withdrawal paid; a suggestion has no reviewer. */
export type TreasuryMatch = z.infer<typeof match>;

const summary = z.object({
  ref: z.string(),
  id: z.string(),
  title: z.string().nullable(),
  amountLovelace: lovelace,
  enactedEpoch: z.number().int().nonnegative(),
  enactedAt: z.string().nullable(),
  matches: z.array(match),
  suggestions: z.array(match),
});
export type TreasuryWithdrawal = z.infer<typeof summary>;

/** What a decision answers with. */
const state = summary.pick({ matches: true, suggestions: true }).extend({
  revision: z.string(),
  history: z.array(
    z.object({
      id: z.string(),
      changedAt: z.string(),
      reviewer: z.string(),
      evidence: z.string(),
      before: z.array(match),
      after: z.array(match),
    }),
  ),
});
export type TreasuryMatchState = z.infer<typeof state>;

const detail = summary.extend({
  ...state.shape,
  withdrawals: z.array(
    z.object({
      address: z.string(),
      amountLovelace: lovelace,
      isScript: z.boolean(),
    }),
  ),
  known: z.object({
    contracts: z.array(z.object({ instanceId, usedBy: z.string().nullable() })),
    projects: z.array(z.object({ instanceId, projectId: z.string() })),
  }),
});
export type TreasuryMatchItem = z.infer<typeof detail>;

type Decided = { evidence: string; revision: string };
export type TreasuryDecision = Decided &
  (
    | {
        tracking: 'project';
        projects: { instanceId: string; projectId: string }[];
      }
    | { tracking: 'contract'; instanceIds: string[] }
    | { tracking: 'wallet' | 'none' }
  );

export type VendorDecision = Decided & {
  instanceId: string;
  projectId: string | null;
  /** The entity's slug, or null when none was found. */
  vendor: string | null;
};

export async function listTreasuryMatches(page: number, signal?: AbortSignal) {
  const result = await readReview(
    `treasury-matches?page=${page}&pageSize=${reviewPageSize}`,
    reviewPageSchema(summary),
    signal,
  );
  return { data: result.data, next: page < result.totalPages };
}
export async function readTreasuryMatch(id: string, signal?: AbortSignal) {
  if (!isReviewId('treasury', id)) throw new ReviewError(404);
  const item = await readReview(`treasury-matches/${id}`, detail, signal);
  if (item.id !== id) throw new Error('Review response does not match');
  return item;
}
async function decide(
  id: string,
  route: 'decision' | 'vendor',
  decision: TreasuryDecision | VendorDecision,
  signal?: AbortSignal,
) {
  if (!isReviewId('treasury', id)) throw new ReviewError(404);
  const response = await reviewRequest(
    `treasury-matches/${id}/${route}`,
    signal,
    decision,
  );
  return state.parse(await response.json());
}
export const decideTreasuryMatch = (
  id: string,
  decision: TreasuryDecision,
  signal?: AbortSignal,
) => decide(id, 'decision', decision, signal);
export const decideTreasuryVendor = (
  id: string,
  decision: VendorDecision,
  signal?: AbortSignal,
) => decide(id, 'vendor', decision, signal);
