import { z } from 'zod';
import { urls } from '@/constants/urls';

export const catalystExplorerOrigin = 'https://www.catalystexplorer.com';

const catalystUrl = z
  .string()
  .refine((value) => value.startsWith(`${catalystExplorerOrigin}/`));
const count = z.number().int().nonnegative();

/** The Catalyst Explorer group an entity links to; anything malformed reads as none. */
export const catalystGroupSlug = z
  .string()
  .regex(/^[a-z0-9]+(?:[-.][a-z0-9]+)*$/)
  .nullish()
  .catch(null);

/** Missing or malformed reads as unknown, and `linksCatalyst` falls back to the group. */
export const hasCatalystProposals = z.boolean().optional().catch(undefined);

/** Older API builds only name the group; newer ones also link proposals one by one. */
export function linksCatalyst(entity: {
  catalystGroup?: string | null;
  hasCatalystProposals?: boolean;
}): boolean {
  return entity.hasCatalystProposals ?? Boolean(entity.catalystGroup);
}

export const catalystCompletions = [
  'completed',
  'open',
  'did-not-finish',
  'not-started',
] as const;
export type CatalystCompletion = (typeof catalystCompletions)[number];

export const catalystFundingStatuses = [
  'funded',
  'not_approved',
  'over_budget',
  'pending',
  'withdrawn',
  'canceled',
  'leftover',
  'other',
] as const;

const currency = z.enum(['ADA', 'USD', 'USDM']);

const proposal = z.object({
  id: z.string().min(1),
  title: z.string(),
  fund: z.string(),
  campaign: z.string(),
  fundingStatus: z.enum(catalystFundingStatuses).catch('other'),
  completion: z.enum(catalystCompletions),
  paused: z.boolean(),
  currency,
  amount: z.number().nonnegative(),
  paid: z.number().nonnegative().nullable(),
  url: catalystUrl,
});
export type CatalystProposal = z.infer<typeof proposal>;

const catalystGroup = z.object({ slug: z.string().min(1), url: catalystUrl });

export const catalystProposalsSchema = z.preprocess(
  // Older API builds send one `group`; it reads as a list of one.
  (value) =>
    value &&
    typeof value === 'object' &&
    'group' in value &&
    !('groups' in value)
      ? { ...value, groups: [(value as { group: unknown }).group] }
      : value,
  z.object({
    /** Empty when the entity's proposals are linked one by one. */
    groups: z.array(catalystGroup),
    summary: z.object({
      total: count,
      funded: count,
      notFunded: count,
      completed: count,
      open: count,
      didNotFinish: count,
      // Older API builds send no totals; the footer then stays hidden.
      funding: z
        .array(
          z.object({
            currency,
            awarded: z.number().nonnegative(),
            received: z.number().nonnegative(),
          }),
        )
        .catch([])
        .default([]),
    }),
    proposals: z.array(proposal),
    readAt: z.iso.datetime({ offset: true }),
  }),
);
export type CatalystProposals = z.infer<typeof catalystProposalsSchema>;

export type CatalystProposalsResult =
  | { status: 'found'; value: CatalystProposals }
  | { status: 'none' }
  | { status: 'failed' };

/** The name Project Catalyst uses, in every language. */
export const catalystFundName = (fund: number) => `Fund ${fund}`;

/** The numbers of the funds that funded these proposals, newest first. */
export const fundedCatalystFunds = (
  proposals: readonly Pick<CatalystProposal, 'fund' | 'fundingStatus'>[],
): number[] =>
  [
    ...new Set(
      proposals
        .filter(({ fundingStatus }) => fundingStatus === 'funded')
        .map(({ fund }) => Number(/^Fund (\d+)$/.exec(fund)?.[1] ?? 0)),
    ),
  ]
    .filter((fund) => fund > 0)
    .sort((a, b) => b - a);

export const catalystFilters = [
  'all',
  'completed',
  'open',
  'did-not-finish',
  'not-funded',
] as const;
export type CatalystFilter = (typeof catalystFilters)[number];

/** The campaign without the fund prefix the fund column already shows ("F14: Developers" → "Developers"). */
export function campaignName(campaign: string): string {
  return campaign.replace(/^F\d+:\s*/, '');
}

export function filterCatalystProposals(
  proposals: CatalystProposal[],
  filter: CatalystFilter,
): CatalystProposal[] {
  if (filter === 'all') return proposals;
  if (filter === 'not-funded')
    return proposals.filter((p) => p.fundingStatus !== 'funded');
  return proposals.filter((p) => p.completion === filter);
}

export function catalystFilterCount(
  summary: CatalystProposals['summary'],
  filter: CatalystFilter,
): number {
  return {
    all: summary.total,
    completed: summary.completed,
    open: summary.open,
    'did-not-finish': summary.didNotFinish,
    'not-funded': summary.notFunded,
  }[filter];
}

export async function getCatalystProposals(
  slug: string,
): Promise<CatalystProposalsResult> {
  try {
    const response = await fetch(
      `${urls.baseServerUrl.replace(/\/$/, '')}/entities/${encodeURIComponent(slug)}/catalyst-proposals`,
      {
        cache: 'no-store',
        credentials: 'omit',
        redirect: 'error',
        signal: AbortSignal.timeout(20_000),
        headers: { Accept: 'application/json' },
      },
    );
    if (response.status === 404) return { status: 'none' };
    if (!response.ok) return { status: 'failed' };
    const parsed = catalystProposalsSchema.safeParse(await response.json());
    return parsed.success
      ? { status: 'found', value: parsed.data }
      : { status: 'failed' };
  } catch {
    return { status: 'failed' };
  }
}
