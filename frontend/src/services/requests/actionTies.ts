import { z } from 'zod';
import { urls } from '@/constants/urls';
import { isLocale } from '@/constants/locales';
import { headerDestinations } from '@/components/layout/header.types';
import { externalConfig } from '@/lib/external/config';
import { canonicalGovernanceActionId } from '@/lib/governanceActionId';
import { isEntitySlug } from '@/lib/entityRoutes';
import { awardSources } from '@/lib/entityBodyOfWork';
import { actionRefSchema } from '@/lib/entityWalletLinks';
import { endSession, sessionGeneration } from '@/auth/sessionState';
import {
  isReviewId,
  readReview,
  reviewRequest,
  reviewEntitySchema,
  ReviewError,
} from './reviewer';

/** Hosts whose action pages a manager may paste: the site's own, plus Preview. */
const actionPageHosts: readonly string[] = [
  ...externalConfig.internalHosts,
  'preview.1694.io',
];
/** How an action is named everywhere a tie shows it: its title, else its ID. */
export const tieActionTitle = (action: { id: string; title?: string | null }) =>
  action.title?.trim() || action.id;

export function tieActionId(value: string): string | null {
  let input = value.trim();
  if (input.startsWith('https://')) {
    try {
      const url = new URL(input);
      if (
        !actionPageHosts.includes(url.hostname) ||
        url.username ||
        url.password ||
        url.port ||
        url.search ||
        url.hash
      )
        return null;
      const parts = url.pathname.split('/').filter(Boolean);
      if (isLocale(parts[0])) parts.shift();
      if (
        parts.length !== 2 ||
        parts[0] !== headerDestinations.onChain.slice(1)
      )
        return null;
      input = decodeURIComponent(parts[1]);
    } catch {
      return null;
    }
  }
  return canonicalGovernanceActionId(input);
}
const text = z
  .string()
  .trim()
  .min(1)
  .max(5000)
  .refine((value) => !value.includes('\0'));
const evidenceUrl = z
  // Without `abort`, the check below would get text that is no address and throw.
  .url({ protocol: /^https$/, abort: true })
  .max(2000)
  .refine((value) => {
    const url = new URL(value);
    return !url.username && !url.password;
  });
export const tieInputSchema = z.object({
  actionId: z.string().transform((value, ctx) => {
    const id = tieActionId(value);
    if (!id) {
      ctx.addIssue({ code: 'custom', message: 'Invalid action' });
      return z.NEVER;
    }
    return id;
  }),
  statement: text,
  evidenceUrl: evidenceUrl.optional(),
});
export const workInputSchema = z.object({ evidenceUrl });
const awardKey = z.object({ source: z.enum(awardSources), id: z.string() });
export const workKinds = [
  'github_organisation',
  'github_repository',
  'leaderboard_app',
] as const;
/** The body of a request about work, as the API takes it (#892). */
export type WorkRequest = { evidenceUrl: string } & (
  | {
      kind: 'suggest_work';
      work:
        | { kind: 'github_repository'; address: string }
        | { kind: 'leaderboard_app'; name: string };
      award?: z.infer<typeof awardKey>;
    }
  | {
      kind: 'report_link';
      work: { kind: (typeof workKinds)[number]; ref: string };
      award: z.infer<typeof awardKey>;
    }
);
export const pendingTieSchema = z.object({
  id: z.uuid(),
  submittedAt: z.string(),
  action: z.object({
    ref: actionRefSchema,
    id: z.string(),
    title: z.string().nullable(),
  }),
});
export type PendingTie = z.infer<typeof pendingTieSchema>;
const tiedEntity = z.object({
  id: z.string(),
  slug: z.string().nullable(),
  name: z.string(),
});
const reviewActionSchema = pendingTieSchema.extend({
  // An API from before #892 sends requests about actions only, without a kind.
  kind: z.literal('action').default('action'),
  entity: reviewEntitySchema,
  action: pendingTieSchema.shape.action.extend({
    kind: z.string().nullable(),
    submittedAt: z.string().nullable(),
    authors: z.array(z.string()),
    tiedEntities: z.array(tiedEntity),
  }),
  statement: text,
  evidenceUrl: z.url({ protocol: /^https$/ }).nullable(),
  chain: z.object({
    returnAddress: z.string().nullable(),
    linkInForce: z.boolean(),
  }),
});
const reviewWorkSchema = z.object({
  id: z.uuid(),
  kind: z.enum(['suggest_work', 'report_link']),
  submittedAt: z.string(),
  entity: reviewEntitySchema,
  work: z.object({
    kind: z.enum(workKinds),
    ref: z.string(),
    title: z.string(),
    listed: z.boolean(),
    otherEntities: z.array(tiedEntity),
  }),
  award: z
    .object({
      title: z.string(),
      source: z.enum(awardSources).nullable(),
      id: z.string(),
      link: z.enum(['suggested', 'confirmed']).nullable(),
    })
    .nullable(),
  evidenceUrl: z.url({ protocol: /^https$/ }),
});
const reviewTieSchema = z.union([reviewWorkSchema, reviewActionSchema]);
export type ReviewActionTie = z.infer<typeof reviewActionSchema>;
export type ReviewWorkRequest = z.infer<typeof reviewWorkSchema>;
export type ReviewTie = z.infer<typeof reviewTieSchema>;
export type TieDecision =
  { decision: 'tie' } | { decision: 'refuse'; reason: string };
async function managerRequest(
  slug: string,
  signal?: AbortSignal,
  input?: z.infer<typeof tieInputSchema> | WorkRequest,
) {
  if (!isEntitySlug(slug)) throw new ReviewError(404);
  const generation = sessionGeneration();
  const response = await fetch(
    `${urls.baseServerUrl.replace(/\/$/, '')}/entities/${slug}/tie-requests`,
    {
      credentials: 'include',
      cache: 'no-store',
      redirect: 'error',
      signal: signal
        ? AbortSignal.any([signal, AbortSignal.timeout(15000)])
        : AbortSignal.timeout(15000),
      headers: {
        Accept: 'application/json',
        ...(input ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(input ? { method: 'POST', body: JSON.stringify(input) } : {}),
    },
  );
  if (response.status === 401) endSession(generation);
  if (!response.ok) throw new ReviewError(response.status);
  return response.json();
}
export const listPendingTies = async (slug: string, signal?: AbortSignal) =>
  z.array(pendingTieSchema).parse(await managerRequest(slug, signal));
export const submitTieRequest = async (
  slug: string,
  input: z.input<typeof tieInputSchema>,
  signal?: AbortSignal,
) =>
  pendingTieSchema.parse(
    await managerRequest(slug, signal, tieInputSchema.parse(input)),
  );
export async function submitWorkRequest(
  slug: string,
  input: WorkRequest,
  signal?: AbortSignal,
) {
  await managerRequest(slug, signal, input);
}
export const listTies = (signal?: AbortSignal) =>
  readReview('ties', z.array(reviewTieSchema), signal);
export async function readTie(id: string, signal?: AbortSignal) {
  if (!isReviewId('ties', id)) throw new ReviewError(404);
  const item = await readReview(`ties/${id}`, reviewTieSchema, signal);
  if (item.id !== id) throw new Error('Review response does not match');
  return item;
}
export async function decideTie(
  id: string,
  decision: TieDecision,
  signal?: AbortSignal,
) {
  if (!isReviewId('ties', id)) throw new ReviewError(404);
  const body =
    decision.decision === 'tie'
      ? { decision: 'tie' }
      : { decision: 'refuse', reason: text.parse(decision.reason) };
  await reviewRequest(`ties/${id}/decision`, signal, body);
}
