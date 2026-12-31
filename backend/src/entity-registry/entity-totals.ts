import { decimalAmount } from 'src/treasury-contracts/contract-figures';
import { addTokens } from './entity-funds';
import {
  AWARDS_GAPS,
  type AwardedTotals,
  type AwardItem,
  type EntityFunds,
  type TokenAmount,
} from './entity-funds.contract';
import type { CatalystFunding } from './catalyst-proposals.contract';

/** Ada first, then dollars, then dollar tokens; any other asset follows by name. */
const order = ['ADA', 'USD', 'USDM'];
const place = (ticker: string) =>
  order.includes(ticker) ? order.indexOf(ticker) : order.length;

/** A Catalyst Explorer amount as an exact decimal; it publishes at most six places. */
const decimal = (value: number) => value.toFixed(6);

const noFunding: CatalystFunding = { totals: [], unpublished: false };

/**
 * What every program awarded an entity: treasury withdrawals, off-chain programs and
 * Project Catalyst. One amount per currency; nothing is converted.
 * `catalyst` is null when the entity has proposals there that could not be read.
 */
export function awardedTotals(
  funds: EntityFunds | undefined,
  catalyst: CatalystFunding | null = noFunding,
): AwardedTotals | undefined {
  if (funds?.kind !== 'figures') return undefined;
  const { totals = [], missing = [] } = funds.awards ?? {};
  const gaps = AWARDS_GAPS.filter(
    (gap) =>
      missing.includes(gap) ||
      (gap === 'unpublished' && catalyst?.unpublished) ||
      (gap === 'catalyst' && !catalyst),
  );
  return {
    totals: addTokens([
      ...totals,
      ...(catalyst?.totals ?? []).map(({ currency, awarded }): TokenAmount => ({
        ticker: currency,
        amount: decimal(awarded),
      })),
    ])
      .filter(({ amount }) => amount !== '0')
      .sort((a, b) => place(a.ticker) - place(b.ticker)),
    ...(gaps.length ? { missing: gaps } : {}),
  };
}

/**
 * The awards behind `awardedTotals`, for a reader to check them: the largest first in each
 * currency, then what is left out. Absent when there is none.
 */
export function awardItems(
  funds: EntityFunds | undefined,
  catalyst: CatalystFunding | null = noFunding,
): AwardItem[] | undefined {
  if (funds?.kind !== 'figures') return undefined;
  const items: AwardItem[] = [
    ...(funds.awards?.items ?? []),
    ...(catalyst?.totals ?? []).map(({ currency, awarded }): AwardItem => ({
      kind: 'catalyst',
      amount: addTokens([{ ticker: currency, amount: decimal(awarded) }])[0],
    })),
    ...(catalyst?.unpublished
      ? [{ kind: 'catalyst', notCounted: 'unpublished' } as const]
      : []),
    ...(catalyst
      ? []
      : [{ kind: 'catalyst', notCounted: 'catalyst' } as const]),
  ];
  const counted = items.flatMap((item) => ('amount' in item ? [item] : []));
  const size = ({ amount }: TokenAmount) =>
    millionths([{ ticker: '', amount }], ['']);
  counted.sort((a, b) => {
    const currency = place(a.amount.ticker) - place(b.amount.ticker);
    if (currency) return currency;
    const difference = size(b.amount) - size(a.amount);
    return Number(difference > 0n) - Number(difference < 0n);
  });
  const ordered = [...counted, ...items.filter((i) => 'notCounted' in i)];
  return ordered.length ? ordered : undefined;
}

/**
 * What every program has paid an entity so far, in the shape of `awardedTotals`. Unlike there, a 0
 * stays when every payment behind it is known: awarded and not paid yet is not "Not published".
 */
export function paidTotals(
  funds: EntityFunds | undefined,
  catalyst: CatalystFunding | null = noFunding,
): AwardedTotals | undefined {
  if (funds?.kind !== 'figures') return undefined;
  const { distributed, paidInUsdm, awards } = funds;
  const shared = [distributed, paidInUsdm].some(
    (paid) =>
      paid?.kind === 'not attributable' ||
      (paid && 'excludesShared' in paid && paid.excludesShared),
  );
  // Without an ada award there is no payment that somebody could have published.
  const inAda = awards?.items?.some((item) =>
    'amount' in item ? item.amount.ticker === 'ADA' : item.ticker !== 'USDM',
  );
  const gaps = {
    unpublished:
      (inAda && distributed.kind === 'not published') ||
      catalyst?.unpublished ||
      catalyst?.receivedUnpublished,
    shared,
    catalyst: !catalyst,
  };
  const missing = AWARDS_GAPS.filter((gap) => gaps[gap]);
  return {
    totals: addTokens([
      ...('amount' in distributed
        ? [
            {
              ticker: 'ADA',
              amount: decimalAmount(BigInt(distributed.amount), 6),
            },
          ]
        : []),
      ...(('tokens' in distributed && distributed.tokens) || []),
      ...(paidInUsdm?.kind === 'amount'
        ? [{ ticker: paidInUsdm.currency, amount: paidInUsdm.amount }]
        : []),
      ...(catalyst?.totals ?? []).map(({ currency, received }) => ({
        ticker: currency,
        amount: decimal(received),
      })),
    ])
      .filter(({ amount }) => amount !== '0' || !missing.length)
      .sort((a, b) => place(a.ticker) - place(b.ticker)),
    ...(missing.length ? { missing } : {}),
  };
}

/** One currency of the totals, to compare entities by; null when there is nothing in it. */
export const amountIn = (
  totals: AwardedTotals | undefined,
  currency: string,
): bigint | null =>
  totals?.totals.some(({ ticker }) => ticker === currency)
    ? millionths(totals.totals, [currency])
    : null;

/** Rows by a value, in either direction. Rows without one stay last, and equal rows keep their order. */
export function byValue<T>(
  rows: readonly T[],
  valueOf: (row: T) => bigint | string | null,
  dir: 'asc' | 'desc',
): T[] {
  const sign = dir === 'asc' ? 1 : -1;
  return rows
    .map((row) => ({ row, value: valueOf(row) }))
    .sort((a, b) => {
      if (a.value === null || b.value === null)
        return Number(a.value === null) - Number(b.value === null);
      if (a.value === b.value) return 0;
      return a.value < b.value ? -sign : sign;
    })
    .map(({ row }) => row);
}

function millionths(
  totals: readonly TokenAmount[] | undefined,
  tickers: readonly string[],
): bigint {
  return (totals ?? [])
    .filter(({ ticker }) => tickers.includes(ticker))
    .reduce((sum, { amount }) => {
      const [whole, fraction = ''] = amount.split('.');
      return sum + BigInt(whole + fraction.slice(0, 6).padEnd(6, '0'));
    }, 0n);
}

/**
 * Most ada first. We hold no ada price, so dollars never outrank ada: they order
 * entities with the same ada, such as those awarded none. A true zero comes before
 * an unpublished award; what is still equal keeps the order it came in.
 */
export function byAwarded<T extends { id: string }>(
  rows: T[],
  funds: Map<string, EntityFunds>,
  awards: Map<string, AwardedTotals | undefined>,
): T[] {
  const ranked = rows.map((row) => {
    const totals = awards.get(row.id)?.totals;
    const own = funds.get(row.id);
    const isZero = own?.kind === 'figures' && own.awarded.kind === 'zero';
    return {
      row,
      rank: [
        millionths(totals, ['ADA']),
        millionths(totals, ['USD', 'USDM']),
        isZero ? 1n : 0n,
      ],
    };
  });
  return ranked
    .sort((a, b) => {
      const at = a.rank.findIndex((value, i) => value !== b.rank[i]);
      if (at < 0) return 0;
      return a.rank[at] > b.rank[at] ? -1 : 1;
    })
    .map(({ row }) => row);
}
