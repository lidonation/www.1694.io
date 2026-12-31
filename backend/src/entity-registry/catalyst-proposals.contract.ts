import { z } from 'zod';

export const CATALYST_EXPLORER_WEB = 'https://www.catalystexplorer.com';

/** A proposal row from Catalyst Explorer's public `/api/proposals`. */
export const upstreamProposalSchema = z.object({
  id: z.string().min(1),
  title: z.string(),
  status: z.string().nullable(),
  funding_status: z.string().nullable(),
  amount_requested: z.coerce.number().nullable(),
  amount_received: z.coerce.number().nullable(),
  currency: z.string().nullable(),
  link: z.string().nullable(),
  slug: z.string().nullable().optional(),
  fund: z.object({ title: z.string().nullable() }).nullable(),
  campaign: z.object({ title: z.string().nullable() }).nullable(),
});
export type UpstreamProposal = z.infer<typeof upstreamProposalSchema>;

export const upstreamPageSchema = z.object({
  data: z.array(upstreamProposalSchema),
  next_page_url: z.string().nullable().optional(),
  // Required: it is how an answer that ignored the group filter is caught.
  total: z.number().int().nonnegative(),
});

export type CatalystFundingStatus =
  | 'funded'
  | 'not_approved'
  | 'over_budget'
  | 'pending'
  | 'withdrawn'
  | 'canceled'
  | 'leftover'
  | 'other';

/** USDM is a dollar token: neither ada nor dollars. */
const currencies = ['ADA', 'USD', 'USDM'] as const;
export type CatalystCurrency = (typeof currencies)[number];

/** Delivery of a proposal: none until it is funded. */
export type CatalystCompletion =
  'completed' | 'open' | 'did-not-finish' | 'not-started';

export interface CatalystProposal {
  id: string;
  title: string;
  fund: string;
  campaign: string;
  fundingStatus: CatalystFundingStatus;
  completion: CatalystCompletion;
  /** Catalyst Explorer marks the project paused; shown as did-not-finish. */
  paused: boolean;
  currency: CatalystCurrency;
  /** Awarded when funded, otherwise requested. */
  amount: number;
  /** Paid out so far, shown for proposals that did not finish. */
  paid: number | null;
  /** Paid out so far, whatever the completion. */
  received: number;
  url: string;
}

/** Funded proposals' totals in one currency; currencies are never added together. */
export interface CatalystFundingTotal {
  currency: CatalystCurrency;
  awarded: number;
  received: number;
}

/** What Project Catalyst awarded an entity, one amount per currency. */
export interface CatalystFunding {
  totals: CatalystFundingTotal[];
  /** A funded proposal has no amount, or one in a currency we do not know. */
  unpublished: boolean;
  /** A funded proposal does not say what it received, so `received` is too low. */
  receivedUnpublished?: true;
}

export interface CatalystProposalsSummary {
  total: number;
  funded: number;
  notFunded: number;
  completed: number;
  open: number;
  didNotFinish: number;
  funding: CatalystFundingTotal[];
}

export interface CatalystProposals {
  /** Every Catalyst Explorer group the entity runs; empty when its proposals are linked one by one. */
  groups: { slug: string; url: string }[];
  summary: CatalystProposalsSummary;
  proposals: CatalystProposal[];
  readAt: string;
}

const fundingStatuses = new Set<CatalystFundingStatus>([
  'funded',
  'not_approved',
  'over_budget',
  'pending',
  'withdrawn',
  'canceled',
  'leftover',
]);

export function completionOf(status: string | null): CatalystCompletion {
  switch (status) {
    case 'complete':
      return 'completed';
    case 'in_progress':
    case 'onboarding':
      return 'open';
    case 'terminated':
    case 'paused':
      return 'did-not-finish';
    default:
      return 'not-started';
  }
}

const fundNumber = (fund: string) => Number(/\d+/.exec(fund)?.[0] ?? 0);

export function toCatalystProposal(row: UpstreamProposal): CatalystProposal {
  const completion = completionOf(row.status);
  const fundingStatus = fundingStatuses.has(
    row.funding_status as CatalystFundingStatus,
  )
    ? (row.funding_status as CatalystFundingStatus)
    : 'other';
  const url =
    row.link?.startsWith(`${CATALYST_EXPLORER_WEB}/`) === true
      ? row.link
      : `${CATALYST_EXPLORER_WEB}/en/proposals/${encodeURIComponent(row.slug ?? row.id)}`;
  return {
    id: row.id,
    title: row.title,
    fund: row.fund?.title ?? '',
    campaign: (row.campaign?.title ?? '').replace(/\s+/g, ' ').trim(),
    fundingStatus,
    completion,
    paused: row.status === 'paused',
    currency: currencies.find((c) => c === row.currency) ?? 'ADA',
    amount: row.amount_requested ?? 0,
    paid: completion === 'did-not-finish' ? row.amount_received : null,
    received: row.amount_received ?? 0,
    url,
  };
}

/**
 * What the rows were awarded. A proposal shown one by one falls back to 0 and to ada,
 * which a total must not count as published.
 */
export function catalystFunding(
  rows: readonly UpstreamProposal[],
): CatalystFunding {
  const known = rows.filter(
    (row) =>
      row.amount_requested !== null &&
      currencies.some((currency) => currency === row.currency),
  );
  return {
    totals: summarise(known.map(toCatalystProposal)).funding,
    unpublished: rows.some(
      (row) => row.funding_status === 'funded' && !known.includes(row),
    ),
    ...(rows.some(
      (row) => row.funding_status === 'funded' && row.amount_received === null,
    )
      ? { receivedUnpublished: true }
      : {}),
  };
}

/** Newest fund first, then title. */
export function byNewestFund(a: CatalystProposal, b: CatalystProposal) {
  return (
    fundNumber(b.fund) - fundNumber(a.fund) || a.title.localeCompare(b.title)
  );
}

export function summarise(
  proposals: CatalystProposal[],
): CatalystProposalsSummary {
  const count = (test: (p: CatalystProposal) => boolean) =>
    proposals.filter(test).length;
  const funded = count((p) => p.fundingStatus === 'funded');
  return {
    total: proposals.length,
    funded,
    notFunded: proposals.length - funded,
    completed: count((p) => p.completion === 'completed'),
    open: count((p) => p.completion === 'open'),
    didNotFinish: count((p) => p.completion === 'did-not-finish'),
    funding: currencies.flatMap((currency) => {
      const rows = proposals.filter(
        (p) => p.fundingStatus === 'funded' && p.currency === currency,
      );
      if (rows.length === 0) return [];
      const sum = (pick: (p: CatalystProposal) => number) =>
        rows.reduce((total, p) => total + pick(p), 0);
      return [
        {
          currency,
          awarded: sum((p) => p.amount),
          received: sum((p) => p.received),
        },
      ];
    }),
  };
}
