import { z } from 'zod';
import { urls } from '@/constants/urls';

export const reviewQueues = ['claims', 'disputes', 'changes'] as const;
export type ReviewQueue = (typeof reviewQueues)[number];
export const reviewPageSize = 24;
const claimId = z.uuid();
const reference = z
  .string()
  .regex(/^dsp_[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/);
const common = z.object({ entityId: z.string(), submittedAt: z.string() });
const claim = common.extend({
  id: claimId,
  state: z.enum(['submitted', 'in_review', 'approved', 'declined']),
  name: z.string(),
  role: z.string(),
  email: z.string(),
  emailConfirmedAt: z.string().nullable(),
  code: z.string(),
  publishedCodeUrl: z.string(),
  note: z.string(),
  stakeKey: z.string(),
  reason: z.string().nullable(),
});
const dispute = common.extend({
  reference,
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
  outcome: z.string().nullable(),
});
export type Claim = z.infer<typeof claim>;
export type Dispute = z.infer<typeof dispute>;
export type Decision =
  | { decision: 'start_review' | 'approve' }
  | { decision: 'decline'; reason: string }
  // Closing with a change arrives with the rebuilt screens (UI Build 13.33).
  | { changed: false; words: string };
export function isReviewId(queue: 'claims' | 'disputes', id: string) {
  return (queue === 'claims' ? claimId : reference).safeParse(id).success;
}
export class ReviewError extends Error {
  constructor(readonly status: number) {
    super('Review request failed');
  }
}
async function request(
  path: string,
  signal?: AbortSignal,
  decision?: Decision,
) {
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
        ...(decision ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(decision ? { method: 'POST', body: JSON.stringify(decision) } : {}),
    },
  );
  if (!response.ok) throw new ReviewError(response.status);
  return response;
}
export function reviewNotFound(error: unknown) {
  return error instanceof ReviewError && [401, 403, 404].includes(error.status);
}
export async function checkChangesAccess(signal: AbortSignal) {
  const response = await request('details?page=1&pageSize=1', signal);
  await response.body?.cancel();
  return true as const;
}
export async function listReview(
  queue: 'claims' | 'disputes',
  page: number,
  signal: AbortSignal,
) {
  const response = await request(
    `${queue}?page=${page}&pageSize=${reviewPageSize}`,
    signal,
  );
  const data: unknown = await response.json();
  if (queue === 'claims') {
    const result = z
      .object({
        data: z.array(claim),
        totalPages: z.number().int().nonnegative(),
      })
      .parse(data);
    return { data: result.data, next: page < result.totalPages };
  }
  const result = z.object({ data: z.array(dispute) }).parse(data);
  return { data: result.data, next: result.data.length === reviewPageSize };
}
export async function readReview(
  queue: 'claims' | 'disputes',
  id: string,
  signal: AbortSignal,
) {
  if (!isReviewId(queue, id)) throw new ReviewError(404);
  const response = await request(`${queue}/${id}`, signal);
  const item = (queue === 'claims' ? claim : dispute).parse(
    await response.json(),
  );
  if (('id' in item ? item.id : item.reference) !== id)
    throw new Error('Review response does not match the selected item');
  return item;
}
export async function saveReview(
  queue: 'claims' | 'disputes',
  id: string,
  decision: Decision,
  signal: AbortSignal,
) {
  if (!isReviewId(queue, id)) throw new ReviewError(404);
  await request(
    `${queue}/${id}/${queue === 'claims' ? 'decide' : 'close'}`,
    signal,
    decision,
  );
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
