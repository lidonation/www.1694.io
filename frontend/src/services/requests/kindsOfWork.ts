import { z } from 'zod';
import { kindOfWorkSchema, type KindOfWork } from '@/lib/kindsOfWork';
import {
  isReviewId,
  readReview,
  ReviewError,
  reviewPageSchema,
  reviewPageSize,
  reviewRequest,
} from './reviewer';

const row = z.object({
  id: z.string(),
  kind: kindOfWorkSchema,
  note: z.string(),
  reviewer: z.string().nullable(),
  reviewedOn: z.string().nullable(),
});
/** A kind a person confirmed, or a suggestion, which has no reviewer. */
export type KindRow = z.infer<typeof row>;

const summary = z.object({
  id: z.string(),
  subject: z.enum(['project', 'action', 'proposal']),
  instanceId: z.string().nullable(),
  ref: z.string(),
  title: z.string().nullable(),
  appearedAt: z.string().nullable(),
  current: row.nullable(),
  suggestion: row.nullable(),
});
export type KindSummary = z.infer<typeof summary>;

/** What a decision answers with. */
const state = summary.pick({ current: true, suggestion: true }).extend({
  revision: z.string().nullable(),
  history: z.array(row),
});
export type KindState = z.infer<typeof state>;

const detail = summary.extend({
  ...state.shape,
  description: z.string().nullable(),
  actions: z.array(z.string()),
});
export type KindItem = z.infer<typeof detail>;

const itemPath = (id: string) => {
  if (!isReviewId('kinds', id)) throw new ReviewError(404);
  return `kinds/${encodeURIComponent(id)}`;
};

export async function listKinds(page: number, signal?: AbortSignal) {
  const result = await readReview(
    `kinds?page=${page}&pageSize=${reviewPageSize}`,
    reviewPageSchema(summary),
    signal,
  );
  return { data: result.data, next: page < result.totalPages };
}
export async function readKind(id: string, signal?: AbortSignal) {
  const item = await readReview(itemPath(id), detail, signal);
  if (item.id !== id) throw new Error('Review response does not match');
  return item;
}
export async function decideKind(
  id: string,
  decision: { kind: KindOfWork; note: string; revision: string | null },
  signal?: AbortSignal,
) {
  const response = await reviewRequest(
    `${itemPath(id)}/decision`,
    signal,
    decision,
  );
  return state.parse(await response.json());
}
