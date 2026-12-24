import { z } from 'zod';
import { isEntitySlug } from '@/lib/entityRoutes';
import { actionRefSchema } from '@/lib/entityWalletLinks';
import {
  ReviewError,
  readReview,
  reviewEntitySchema as entity,
  reviewPageSchema,
  reviewPageSize,
  reviewRequest,
} from './reviewer';

const date = z.iso.datetime({ offset: true });
const count = z.number().int().nonnegative();
const waiting = z.object({ claims: count, changes: count, ties: count });
const action = z.object({
  ref: actionRefSchema,
  id: z.string().regex(/^gov_action1[a-z0-9]+$/),
  title: z.string().nullable(),
});
const drepIdSchema = z.string().regex(/^drep(?:_script)?1[a-z0-9]+$/);
const method = z.enum([
  'signed_message',
  'signed_message_offline',
  'transaction',
  'transaction_reviewed',
]);
const row = z.object({ entity, linksInForce: count, waiting });
export const reviewEntityDetailSchema = z.object({
  entity,
  status: z.enum(['unclaimed', 'claimed', 'claimed_wallet_linked']),
  waiting,
  linksInForce: z.array(
    z.object({
      id: z.uuid(),
      stakeAddress: z.string().min(1),
      action,
      method,
      state: z.enum(['linked', 'last_confirmed']),
      provedAt: date,
      sharedWithActions: count.nullable(),
    }),
  ),
  endedLinks: z.array(
    z.object({
      id: z.uuid(),
      stakeAddress: z.string().min(1),
      action,
      method: method.nullable(),
      provedAt: date.nullable(),
      state: z.enum(['withdrawn', 'revoked']),
      endedBy: z.enum(['The entity', 'Lido Nation']),
      endedAt: date,
      reason: z.string().nullable(),
    }),
  ),
  managers: z.array(
    z.object({
      claimId: z.uuid(),
      name: z.string(),
      role: z.string(),
      approvedAt: date,
    }),
  ),
  actions: z.array(
    action.extend({
      basis: z.enum(['action_metadata', 'public_record', 'lido_nation']),
      recordedOn: z.string(),
    }),
  ),
  untiedActions: z.array(action.extend({ untiedAt: date, reason: z.string() })),
  dreps: z
    .array(
      z.object({
        id: drepIdSchema,
        basis: z.enum(['public_record', 'lido_nation']),
        recordedOn: z.string(),
        evidence: z.string(),
      }),
    )
    // An API older than #838 answers without the field during a rollout.
    .default([]),
});
export type ReviewEntityDetail = z.infer<typeof reviewEntityDetailSchema>;
export type ReviewEntityRow = z.infer<typeof row>;
export type EntityDecisionTarget = {
  kind: 'revoke' | 'remove' | 'untie' | 'unlink';
  id: string;
};

export function entityDecisionReason(
  kind: EntityDecisionTarget['kind'],
  reason: string,
) {
  const text = reason.trim();
  if (
    !text ||
    text.length > (kind === 'revoke' ? 1000 : 5000) ||
    text.includes('\0') ||
    (kind === 'revoke' &&
      /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(text.replace(/\n/g, ' ')))
  )
    throw new Error('Write a reason without control characters.');
  return text;
}
export async function listReviewEntities(
  q: string,
  page: number,
  signal?: AbortSignal,
) {
  const params = new URLSearchParams({
    q,
    page: String(page),
    pageSize: String(reviewPageSize),
  });
  const result = await readReview(
    `entities?${params}`,
    reviewPageSchema(row),
    signal,
  );
  return { data: result.data, next: page < result.totalPages };
}
export async function readReviewEntity(slug: string, signal?: AbortSignal) {
  if (!isEntitySlug(slug)) throw new ReviewError(404);
  const result = await readReview(
    `entities/${encodeURIComponent(slug)}`,
    reviewEntityDetailSchema,
    signal,
  );
  if (result.entity.slug !== slug)
    throw new Error('Review response does not match');
  return result;
}
export async function endReviewEntityRelation(
  entityId: string,
  target: EntityDecisionTarget,
  reason: string,
  signal?: AbortSignal,
) {
  const text = entityDecisionReason(target.kind, reason);
  if (target.kind === 'untie') actionRefSchema.parse(target.id);
  else if (target.kind === 'unlink') drepIdSchema.parse(target.id);
  else z.uuid().parse(target.id);
  const section = {
    revoke: 'wallet-links',
    remove: 'managers',
    untie: 'actions',
    unlink: 'dreps',
  }[target.kind];
  await reviewRequest(
    `entities/${encodeURIComponent(entityId)}/${section}/${encodeURIComponent(target.id)}/${target.kind}`,
    signal,
    { reason: text },
  );
}

export type DRepLinkDraft = {
  drepId: string;
  evidenceUrl: string;
  statement: string;
};
/** What a link needs before it is sent, in the form's order; the API checks the same and that the DRep exists. */
export const drepLinkSchema = z.object({
  drepId: z.string().trim().max(128).pipe(drepIdSchema),
  evidenceUrl: z
    .string()
    .trim()
    .max(2000)
    .pipe(
      z.url({ protocol: /^https$/ }).refine((value) => {
        const url = new URL(value);
        return value.startsWith('https://') && !url.username && !url.password;
      }),
    ),
  statement: z
    .string()
    .trim()
    .min(1)
    .max(5000)
    .refine((value) => !value.includes('\0')),
});
export async function linkReviewEntityDRep(
  entityId: string,
  draft: DRepLinkDraft,
  signal?: AbortSignal,
) {
  await reviewRequest(
    `entities/${encodeURIComponent(entityId)}/dreps`,
    signal,
    drepLinkSchema.parse(draft),
  );
}
