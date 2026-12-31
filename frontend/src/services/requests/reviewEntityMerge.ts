import { z } from 'zod';
import { isEntitySlug } from '@/lib/entityRoutes';
import { actionRefSchema } from '@/lib/entityWalletLinks';
import { reviewEntityDetailSchema } from './reviewEntities';
import {
  readReview,
  ReviewError,
  reviewEntitySchema,
  reviewRequest,
} from './reviewer';

const slug = z.string().refine(isEntitySlug);
const date = z.iso.datetime({ offset: true });
const entry = reviewEntityDetailSchema
  .pick({ entity: true, status: true, actions: true, linksInForce: true })
  .extend({
    created: z.object({
      at: date,
      by: z.enum(['Public record', 'Lido Nation', 'The entity']),
      change: z.string(),
    }),
    proposals: z.array(
      z.object({
        source: z.string(),
        id: z.string(),
        title: z.string().nullable(),
        recordedOn: z.string(),
      }),
    ),
  });
const blocker = z.union([
  z.object({
    kind: z.literal('claims'),
    claimIds: z.tuple([z.uuid(), z.uuid()]),
  }),
  z.object({
    kind: z.enum(['wallet_links', 'tie_requests', 'untied_action']),
    network: z.enum(['mainnet', 'preview', 'preprod']),
    actionRef: actionRefSchema,
  }),
  z.object({
    kind: z.literal('work_requests'),
    network: z.enum(['mainnet', 'preview', 'preprod']),
    work: z.string(),
  }),
]);
const comparison = z.object({
  entries: z.tuple([entry, entry]),
  proposedToStay: slug,
  blockers: z.array(blocker),
});
const summary = reviewEntitySchema.pick({ id: true, name: true, slug: true });
const result = z.object({
  merged: summary,
  into: summary,
  mergedAt: date,
  recordId: z.string().min(1),
});

export type MergeEntry = z.infer<typeof entry>;
export type MergeBlocker = z.infer<typeof blocker>;
export type MergeComparison = z.infer<typeof comparison>;
export type MergeResult = z.infer<typeof result>;

function path(from: string, into: string) {
  if (!isEntitySlug(from) || !isEntitySlug(into) || from === into)
    throw new ReviewError(422);
  return `entities/${encodeURIComponent(from)}/merge`;
}

export async function compareReviewEntities(
  from: string,
  other: string,
  signal?: AbortSignal,
) {
  const data = await readReview(
    `${path(from, other)}?${new URLSearchParams({ with: other })}`,
    comparison,
    signal,
  );
  const [first, second] = data.entries;
  if (
    first.entity.slug !== from ||
    second.entity.slug !== other ||
    first.entity.id === second.entity.id ||
    (data.proposedToStay !== from && data.proposedToStay !== other)
  )
    throw new Error('Merge comparison does not match the entries');
  return data;
}

export async function mergeReviewEntities(
  from: string,
  into: string,
  signal?: AbortSignal,
) {
  const response = await reviewRequest(path(from, into), signal, { into });
  const data = result.parse(await response.json());
  if (data.merged.slug !== from || data.into.slug !== into)
    throw new Error('Merge result does not match the entries');
  return data;
}
