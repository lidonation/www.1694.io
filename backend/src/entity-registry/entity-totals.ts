import { addTokens } from './entity-funds';
import {
  AWARDS_GAPS,
  type AwardedTotals,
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
