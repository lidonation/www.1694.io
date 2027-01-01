import { agreementPaid } from '../actions-proposals/agreement.contract';
import type {
  ProposalFigure,
  ProposalListRow,
} from '../actions-proposals/proposal-list.contract';
import type { IndexedAction } from '../governance-actions/governance-action-record.sql';
import type { ActionTreasury } from '../governance-actions/governance-action-record.types';
import { decimalAmount } from '../treasury-contracts/contract-figures';
import {
  byNewestFund,
  toCatalystProposal,
  type UpstreamProposal,
} from './catalyst-proposals.contract';
import {
  AWARD_SOURCES,
  type AwardAmount,
  type AwardMeaning,
  type AwardSource,
  type AwardSourceSummary,
  type AwardSum,
  type EntityAward,
} from './entity-awards.contract';
import {
  actionPart,
  adaToLovelace,
  addDecimals,
  type PaidProject,
} from './entity-funds';

/** The funding groups whose own rounds award money. A treasury withdrawal is its own source. */
export const GROUP_SOURCES: Readonly<Record<string, AwardSource>> = {
  intersect: 'intersect-grants',
  alphagrowth: 'alphagrowth',
  'cardano-builder-dao': 'cardano-builder-dao',
  amaru: 'amaru',
};

/** One source's awards, with the oldest date they were read on. */
export type SourceRead = {
  source: AwardSource;
  readAt: string;
  awards: EntityAward[];
};
export type Round = EntityAward['round'];

export const decimal = (value: number) =>
  decimalAmount(adaToLovelace(value), 6);
const ada = (lovelace: bigint): AwardSum => ({
  currency: 'ADA',
  value: decimalAmount(lovelace, 6),
});
const published = (meaning: AwardMeaning, sum: AwardSum): AwardAmount => ({
  availability: 'published',
  meaning,
  ...sum,
});
const fromFigure = (
  meaning: AwardMeaning,
  figure: ProposalFigure,
): AwardAmount =>
  'value' in figure
    ? published(meaning, { currency: 'ADA', value: decimal(figure.value) })
    : { availability: 'not published', meaning };

/** The award in one row of a funding round. Null for a request nobody funded. */
export function roundAward(
  source: AwardSource,
  row: ProposalListRow,
  round: Round,
  shared: boolean,
): EntityAward | null {
  const base = {
    source,
    id: row.id,
    round,
    title: row.title,
    record: { kind: 'proposal', id: row.id },
    shared,
  } as const;
  if (row.agreement) {
    const { currency, payments } = row.agreement;
    return {
      ...base,
      status: 'paid',
      date: payments
        .map(({ paidOn }) => paidOn)
        .sort()
        .at(-1),
      amount: published('paid', {
        currency,
        value: decimal(agreementPaid(row.agreement)),
      }),
    };
  }
  if (row.grant)
    return row.reachedSteps.includes('awarded')
      ? {
          ...base,
          status: row.grant.status.state,
          date: null,
          amount: fromFigure('awarded', row.awarded),
        }
      : null;
  if (row.kind !== 'award') return null;
  return {
    ...base,
    status: 'paid',
    date: row.distributionDate ?? null,
    amount: fromFigure('paid', row.paid),
  };
}

/** What a project was paid, unless it also pays for other actions: then no part of it is this award's. */
function projectSums({ contract, paid }: PaidProject): AwardSum[] | null {
  if (contract.sharedWith?.length) return null;
  return 'tokens' in paid
    ? paid.tokens.map(({ ticker, amount }) => ({
        currency: ticker,
        value: amount,
      }))
    : [ada(paid.lovelace)];
}

function reachedSums(treasury: ActionTreasury, readAt: string) {
  const { distributed } = actionPart(treasury, readAt);
  if (distributed.availability !== 'projects')
    return 'lovelace' in distributed ? [ada(distributed.lovelace)] : null;
  const sums = distributed.projects.map(projectSums);
  return sums.every((part) => part !== null) ? addSums(sums.flat()) : null;
}

/** An enacted treasury withdrawal. The amount is what was withdrawn, whatever has reached the entity. */
export function treasuryAward(
  ref: string,
  action: IndexedAction,
  treasury: ActionTreasury,
  round: Round,
  title: string | null,
  shared: boolean,
): EntityAward {
  const enacted = action.boundaries.find(
    ({ epoch }) => epoch === action.enacted_epoch,
  );
  // What was paid cannot be split between the entities that share an award.
  const reached = shared
    ? null
    : reachedSums(treasury, action.updated_at.toISOString());
  return {
    source: 'cardano-treasury',
    id: ref,
    round,
    title: action.title ?? title,
    record: { kind: 'governance-action', id: ref },
    status: 'enacted',
    date: enacted?.start.slice(0, 10) ?? null,
    amount:
      treasury.awarded.availability === 'measured'
        ? published('withdrawn', ada(BigInt(treasury.awarded.amountLovelace)))
        : { availability: 'not published', meaning: 'withdrawn' },
    ...(reached ? { reached } : {}),
    shared,
  };
}

/**
 * Funded Project Catalyst proposals, newest fund first. They carry no date: Catalyst Explorer
 * gives most awards of Funds 11 to 13 the same one, long after their votes.
 */
export function catalystAwards(
  rows: readonly UpstreamProposal[],
): EntityAward[] {
  const upstream = new Map(rows.map((row) => [row.id, row]));
  return rows
    .map(toCatalystProposal)
    .filter(({ fundingStatus }) => fundingStatus === 'funded')
    .sort(byNewestFund)
    .map(({ id, title, fund, completion, url }): EntityAward => {
      const { currency, amount_requested, amount_received } = upstream.get(id);
      const sum = (value: number | null): AwardSum | null =>
        value === null || !currency
          ? null
          : { currency, value: decimal(value) };
      const awarded = sum(amount_requested);
      const received = sum(amount_received);
      return {
        source: 'project-catalyst',
        id,
        round: fund ? { label: fund, page: null } : null,
        title,
        record: { kind: 'catalyst-proposal', id, url },
        status: completion,
        date: null,
        amount: received
          ? published('received', received)
          : { availability: 'not published', meaning: 'received' },
        ...(awarded && awarded.value !== received?.value ? { awarded } : {}),
        shared: null,
      };
    });
}

/** One exact sum for each currency, in the order they first appear. */
export function addSums(sums: readonly AwardSum[]): AwardSum[] {
  const totals = new Map<string, string>();
  for (const { currency, value } of sums)
    totals.set(currency, addDecimals(totals.get(currency) ?? '0', value));
  return [...totals].map(([currency, value]) => ({ currency, value }));
}

/** Newest first, and undated last; rows of one date keep their source's order. */
export const byNewestDate = (a: EntityAward, b: EntityAward) =>
  (b.date ?? '').localeCompare(a.date ?? '');

export const inSourceOrder = (
  a: { source: AwardSource },
  b: { source: AwardSource },
) => AWARD_SOURCES.indexOf(a.source) - AWARD_SOURCES.indexOf(b.source);

export function sourceSummary({
  source,
  readAt,
  awards,
}: SourceRead): Extract<AwardSourceSummary, { availability: 'read' }> {
  const own = awards.filter(({ shared }) => !shared);
  const totals = (
    ['withdrawn', 'awarded', 'paid', 'received'] as const
  ).flatMap((meaning) =>
    addSums(
      own.flatMap(({ amount }) =>
        amount.availability === 'published' && amount.meaning === meaning
          ? [{ currency: amount.currency, value: amount.value }]
          : [],
      ),
    ).map((sum) => ({ meaning, ...sum })),
  );
  // What was awarded in full, beside what was received, in a currency where the two differ.
  const differs = new Set(own.flatMap((a) => a.awarded?.currency ?? []));
  const awarded = addSums(
    own.flatMap(({ amount, awarded }) =>
      awarded
        ? [awarded]
        : amount.availability === 'published'
          ? [{ currency: amount.currency, value: amount.value }]
          : [],
    ),
  ).filter(({ currency }) => differs.has(currency));
  return {
    source,
    availability: 'read',
    readAt,
    awards: awards.length,
    totals: [
      ...totals,
      ...awarded.map((sum) => ({ meaning: 'awarded' as const, ...sum })),
    ],
    notPublished: own.filter(
      ({ amount }) => amount.availability === 'not published',
    ).length,
    shared: awards.length - own.length,
  };
}
