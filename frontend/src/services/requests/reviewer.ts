import { z } from 'zod';
import { urls } from '@/constants/urls';
import { entityDetailChangeSchema } from '@/lib/entityDetails';
import { isEntitySlug } from '@/lib/entityRoutes';
import { canonicalGovernanceActionId } from '@/lib/governanceActionId';
import {
  actionRefSchema,
  txHashSchema,
  walletLinkMetadataSchema,
} from '@/lib/entityWalletLinks';

export {
  reviewQueues,
  reviewSections,
  type ReviewQueue,
  type ReviewSection,
} from '@/lib/reviewRoutes';

/** Queues the review API counts and lists today. */
export const countedQueues = [
  'claims',
  'disputes',
  'changes',
  'plutus',
  'ties',
  'treasury',
  'kinds',
] as const;
export type CountedQueue = (typeof countedQueues)[number];
export const isCountedQueue = (queue: string): queue is CountedQueue =>
  (countedQueues as readonly string[]).includes(queue);

export const reviewPageSize = 24;
/** The API's largest page; reading one entity's changes walks the queue in these. */
const changesPageSize = 100;
const claimId = z.uuid();
const reference = z
  .string()
  .regex(/^dsp_[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/);
const slug = z.string().refine(isEntitySlug);

/** The entity beside every item (spec 18 section 5; #614's `ReviewEntity`). */
const reviewEntity = z.object({
  id: z.string(),
  slug,
  name: z.string(),
  kind: z.string(),
  initials: z.string(),
  logo: z
    .object({
      light: z.string(),
      dark: z.string(),
      icon: z.string().nullable(),
    })
    .nullable(),
  managers: z.number().int().nonnegative(),
  domain: z.string().nullable(),
});
export type ReviewEntity = z.infer<typeof reviewEntity>;

const counts = z.object({
  claims: z.number().int().nonnegative(),
  disputes: z.number().int().nonnegative(),
  changes: z.number().int().nonnegative(),
  plutus: z.number().int().nonnegative(),
  ties: z.number().int().nonnegative().default(0),
  /** Null when the API could not count it, or is too old to. */
  treasury: z.number().int().nonnegative().nullable().default(null),
  kinds: z.number().int().nonnegative().nullable().default(null),
  total: z.number().int().nonnegative(),
});
export type ReviewCounts = z.infer<typeof counts>;

const claim = z.object({
  id: claimId,
  entityId: z.string(),
  state: z.enum(['submitted', 'in_review', 'approved', 'declined']),
  queueState: z
    .enum(['waiting_for_email', 'submitted', 'in_review'])
    .nullable(),
  name: z.string(),
  role: z.string(),
  email: z.string(),
  emailConfirmedAt: z.string().nullable(),
  emailLinkSentAt: z.string().nullable(),
  emailLinkExpiresAt: z.string().nullable(),
  code: z.string(),
  publishedCodeUrl: z.string(),
  note: z.string(),
  stakeKey: z.string(),
  submittedAt: z.string(),
  reviewStartedAt: z.string().nullable(),
  reviewStartedBy: z.string().nullable(),
  decidedAt: z.string().nullable(),
  reason: z.string().nullable(),
  entity: reviewEntity,
});
export type Claim = z.infer<typeof claim>;

const dispute = z.object({
  reference,
  entityId: z.string(),
  state: z.enum(['open', 'closed']),
  subject: z.enum([
    'wrong_managers',
    'wrong_detail',
    'wrong_wallet',
    'wrong_attribution',
    'other',
  ]),
  text: z.string(),
  email: z.string(),
  account: z.string().nullable(),
  submittedAt: z.string(),
  closedAt: z.string().nullable(),
  outcome: z.string().nullable(),
  changed: z.boolean().nullable(),
  entity: reviewEntity,
});
export type Dispute = z.infer<typeof dispute>;

const reviewedField = z.enum(['name', 'logo', 'website']);
const detailChange = entityDetailChangeSchema.extend({
  entityId: z.string(),
  field: reviewedField,
});
export type ReviewChange = z.infer<typeof detailChange>;
const changesItem = z.object({
  entity: reviewEntity,
  checkedDomains: z.array(z.string()),
  submittedAt: z.string(),
  changes: z.array(detailChange).min(1),
});
/** One item of Changes waiting: one entity's pending changes (spec 18 section 5.3). */
export type ChangesItem = z.infer<typeof changesItem>;

const plutusId = z.uuid();
const plutusItem = z.object({
  id: plutusId,
  entity: z.object({
    id: z.string(),
    name: z.string(),
    slug: slug.nullable(),
  }),
  action: z.object({
    ref: actionRefSchema,
    id: z.string().regex(/^gov_action1[a-z0-9]+$/),
    title: z.string().nullable(),
    stakeAddress: z.string().min(1),
  }),
  transaction: z.object({
    hash: txHashSchema,
    index: z.number().int().nonnegative().nullable(),
    blockHeight: z.number().int().nonnegative(),
    blockTime: z.string(),
    metadata: walletLinkMetadataSchema,
  }),
  script: z.object({
    hash: z.string().regex(/^[a-f0-9]{56}$/),
    version: z.enum(['plutusV1', 'plutusV2', 'plutusV3']),
    size: z.number().int().positive().nullable(),
    cbor: z
      .string()
      .min(2)
      .regex(/^(?:[a-f0-9]{2})+$/i),
    explorerUrl: z.url({ protocol: /^https$/ }),
  }),
  issuedAt: z.string(),
  foundAt: z.string(),
});
/** One item of Plutus scripts: a link proved by a Plutus script's transaction (spec 18 section 5.4). */
export type PlutusItem = z.infer<typeof plutusItem>;

const entityPage = <T extends z.ZodType>(row: T) =>
  z.object({
    data: z.array(row),
    totalPages: z.number().int().nonnegative(),
  });

export type ClaimDecision =
  | { decision: 'start_review' | 'approve' }
  | { decision: 'decline'; reason: string };
export type PlutusDecision =
  { decision: 'publish' } | { decision: 'refuse'; reason: string };
export type DisputeDecision = { changed: boolean; words: string };
export type ChangeDecision =
  | { id: string; decision: 'approve' }
  | { id: string; decision: 'refuse'; reason: string };

export function isReviewId(
  queue: 'claims' | 'disputes' | 'plutus' | 'ties' | 'treasury' | 'kinds',
  id: string,
) {
  const schema = {
    claims: claimId,
    disputes: reference,
    plutus: plutusId,
    ties: z.uuid(),
    treasury: z
      .string()
      .refine((value) => canonicalGovernanceActionId(value) === value),
    kinds: z
      .string()
      .max(600)
      .regex(/^(?:project:[a-f0-9]{56}|action|proposal):./),
  };
  return schema[queue].safeParse(id).success;
}

export class ReviewError extends Error {
  constructor(
    readonly status: number,
    /** Why the API refused what the reviewer wrote (422), in its own words. */
    readonly refusal?: string,
  ) {
    super('Review request failed');
  }
}
/** The API answers 404 to anyone not on the reviewers' list (spec 18 decision 2). */
export function reviewNotFound(error: unknown) {
  return error instanceof ReviewError && [401, 403, 404].includes(error.status);
}
/** 409: someone else moved the item, or the claimant has not confirmed the email. */
export const reviewConflict = (error: unknown) =>
  error instanceof ReviewError && error.status === 409;

async function refusalOf(response: Response) {
  if (response.status !== 422) return undefined;
  const body = z
    .object({ message: z.string() })
    .safeParse(await response.json().catch(() => null));
  return body.data?.message;
}

async function request(path: string, signal?: AbortSignal, body?: unknown) {
  const response = await fetch(
    `${urls.baseServerUrl.replace(/\/$/, '')}/entity-review/${path}`,
    {
      cache: 'no-store',
      credentials: 'include',
      redirect: 'error',
      signal: signal
        ? AbortSignal.any([signal, AbortSignal.timeout(15000)])
        : AbortSignal.timeout(15000),
      headers: {
        Accept: 'application/json',
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(body ? { method: 'POST', body: JSON.stringify(body) } : {}),
    },
  );
  if (!response.ok)
    throw new ReviewError(response.status, await refusalOf(response));
  return response;
}
const read = async <T extends z.ZodType>(
  path: string,
  schema: T,
  signal?: AbortSignal,
): Promise<z.infer<T>> =>
  schema.parse(await (await request(path, signal)).json());
/** The review API's transport and shared shapes, for the look-up's own requests (#618). */
export {
  entityPage as reviewPageSchema,
  read as readReview,
  request as reviewRequest,
  reviewEntity as reviewEntitySchema,
};

/** What waits in each queue: the account menu and the column share this call. */
export const getReviewCounts = (signal?: AbortSignal) =>
  read('queues', counts, signal);

export async function listClaims(page: number, signal?: AbortSignal) {
  const result = await read(
    `claims?page=${page}&pageSize=${reviewPageSize}`,
    entityPage(claim),
    signal,
  );
  return { data: result.data, next: page < result.totalPages };
}
export async function readClaim(id: string, signal?: AbortSignal) {
  if (!isReviewId('claims', id)) throw new ReviewError(404);
  const item = await read(`claims/${id}`, claim, signal);
  if (item.id !== id) throw new Error('Review response does not match');
  return item;
}
export async function decideClaim(
  id: string,
  decision: ClaimDecision,
  signal?: AbortSignal,
) {
  if (!isReviewId('claims', id)) throw new ReviewError(404);
  await request(`claims/${id}/decide`, signal, decision);
}

export async function listDisputes(page: number, signal?: AbortSignal) {
  const { data } = await read(
    `disputes?page=${page}&pageSize=${reviewPageSize}`,
    z.object({ data: z.array(dispute) }),
    signal,
  );
  return { data, next: data.length === reviewPageSize };
}
export async function readDispute(id: string, signal?: AbortSignal) {
  if (!isReviewId('disputes', id)) throw new ReviewError(404);
  const item = await read(`disputes/${id}`, dispute, signal);
  if (item.reference !== id) throw new Error('Review response does not match');
  return item;
}
export async function closeDispute(
  id: string,
  decision: DisputeDecision,
  signal?: AbortSignal,
) {
  if (!isReviewId('disputes', id)) throw new ReviewError(404);
  await request(`disputes/${id}/close`, signal, decision);
}

export async function listChanges(page: number, signal?: AbortSignal) {
  const result = await read(
    `details?page=${page}&pageSize=${reviewPageSize}`,
    entityPage(changesItem),
    signal,
  );
  return { data: result.data, next: page < result.totalPages };
}
/** The API lists entities, not one entity: walk the queue for its slug. Null once nothing of it waits. */
export async function readChanges(entitySlug: string, signal?: AbortSignal) {
  if (!isEntitySlug(entitySlug)) throw new ReviewError(404);
  for (let page = 1; ; page++) {
    const result = await read(
      `details?page=${page}&pageSize=${changesPageSize}`,
      entityPage(changesItem),
      signal,
    );
    const item = result.data.find((group) => group.entity.slug === entitySlug);
    if (item) return item;
    if (page >= result.totalPages) return null;
  }
}
/** Every decision on one entity's changes, saved together or not at all. */
export async function saveChanges(
  entityId: string,
  changes: ChangeDecision[],
  signal?: AbortSignal,
) {
  await request(
    `details/entities/${encodeURIComponent(entityId)}/decisions`,
    signal,
    { changes },
  );
}

/** Plutus links waiting, oldest first; the API answers at most 100 and does not page. */
export const listPlutus = (signal?: AbortSignal) =>
  read('plutus', z.array(plutusItem), signal);
export async function readPlutus(id: string, signal?: AbortSignal) {
  if (!isReviewId('plutus', id)) throw new ReviewError(404);
  const item = await read(`plutus/${id}`, plutusItem, signal);
  if (item.id !== id) throw new Error('Review response does not match');
  return item;
}
/** Publish the link, or refuse it with the reason the manager reads (422 without one). */
export async function decidePlutus(
  id: string,
  decision: PlutusDecision,
  signal?: AbortSignal,
) {
  if (!isReviewId('plutus', id)) throw new ReviewError(404);
  await request(`plutus/${id}/decision`, signal, decision);
}

// The disputes API escapes these five characters. Decode once, then render as React text.
const escaped = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
} as const;
export function disputeText(value: string) {
  return value.replace(
    /&(?:amp|lt|gt|quot|#39);/g,
    (entity) => escaped[entity as keyof typeof escaped],
  );
}
export function reviewEvidenceUrl(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password
      ? url.href
      : null;
  } catch {
    return null;
  }
}
