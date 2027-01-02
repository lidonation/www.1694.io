import {
  sameAward,
  workByAward,
  type AwardSource,
  type AwardWork,
  type EntityBodyOfWork,
  type WorkAward,
} from '@/lib/entityBodyOfWork';

type Sum = { currency: string; value: string };
type Awards = {
  count: number;
  /** Set when these years hold no other kind of award, so the years alone name them. */
  years: string[] | null;
};
export type PaidShare = Awards & { fraction: number };

const decimals = (value: string) => value.split('.')[1]?.length ?? 0;
/** Exact: the amounts are decimal text, and a float would lose the last digits. */
function units(value: string, scale: number) {
  const [whole, fraction = ''] = value.split('.');
  return BigInt(whole + fraction.padEnd(scale, '0'));
}
const total = (values: readonly string[], scale: number) =>
  values.reduce((sum, value) => sum + units(value, scale), BigInt(0));

function groupBy<T>(items: readonly T[], keyOf: (item: T) => string) {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const key = keyOf(item);
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }
  return groups;
}

/** One sum for each currency. Nothing is converted. */
function sums(amounts: readonly Sum[]): Sum[] {
  const byCurrency = groupBy(amounts, ({ currency }) => currency);
  return [...byCurrency].map(([currency, parts]) => {
    const values = parts.map(({ value }) => value);
    const scale = Math.max(...values.map(decimals));
    const digits = `${total(values, scale)}`.padStart(scale + 1, '0');
    const at = digits.length - scale;
    const fraction = digits.slice(at).replace(/0+$/, '');
    return {
      currency,
      value: digits.slice(0, at) + (fraction && `.${fraction}`),
    };
  });
}

/** Cut off, not rounded: 99.9% is not all of it. Below 1% it keeps its first digit. */
function fractionOf(part: string, whole: string) {
  const scale = Math.max(decimals(part), decimals(whole));
  const [paid, awarded] = [units(part, scale), units(whole, scale)];
  if (!awarded) return null;
  let steps = 100;
  while (paid && paid * BigInt(steps) < awarded) steps *= 10;
  return Number((paid * BigInt(steps)) / awarded) / steps;
}

const publishedAmount = ({ amount }: WorkAward) =>
  amount.availability === 'published' ? amount : null;
/** What was paid can be held against what was awarded only in the same currency. */
function comparable(award: WorkAward) {
  const amount = publishedAmount(award);
  return (
    amount !== null &&
    award.reached?.every(({ currency }) => currency === amount.currency)
  );
}
/**
 * What was paid of one award. Nothing paid so far is a real zero when the chain follows the
 * award. Absent when the payments are not published.
 */
export function paidOf(award: WorkAward): readonly Sum[] | undefined {
  const amount = publishedAmount(award);
  if (!award.reached || award.reached.length || !amount) return award.reached;
  return [{ currency: amount.currency, value: '0' }];
}
/** How much of one award was paid. Null when that is not published or not in the same currency. */
export function paidFraction(award: WorkAward) {
  const amount = publishedAmount(award);
  if (!amount || !comparable(award)) return null;
  const [paid] = sums([
    { currency: amount.currency, value: '0' },
    ...(award.reached ?? []),
  ]);
  return fractionOf(paid.value, amount.value);
}
const treasuryAction = (id: string) => ({
  source: 'cardano-treasury' as const,
  id,
});

/** Whether the treasury is among the sources that could not be read. */
export const treasuryUnread = (
  sources: readonly { source: AwardSource; availability: string }[],
) =>
  sources.some(
    ({ source, availability }) =>
      source === 'cardano-treasury' && availability === 'unavailable',
  );

/** What an entity did with earlier treasury money. The action being voted on is not part of it. */
export function treasuryRecord(awards: readonly WorkAward[], action: string) {
  const earlier = awards.filter(
    (award) =>
      award.source === 'cardano-treasury' &&
      !sameAward(award, treasuryAction(action)),
  );
  const own = earlier.filter(({ shared }) => !shared);
  const amounts = own.flatMap((award) => publishedAmount(award) ?? []);

  const kindOf = (award: WorkAward) => {
    if (!award.reached) return 'not published';
    return comparable(award) ? publishedAmount(award)!.currency : 'other';
  };
  const kinds = groupBy(own, kindOf);
  const kindsIn = new Map<string | undefined, Set<string>>();
  for (const award of own) {
    const year = award.date?.slice(0, 4);
    kindsIn.set(year, (kindsIn.get(year) ?? new Set()).add(kindOf(award)));
  }
  const yearsTellApart =
    !kindsIn.has(undefined) &&
    [...kindsIn.values()].every(({ size }) => size === 1);
  const named = (group: readonly WorkAward[]): Awards => ({
    count: group.length,
    years: yearsTellApart
      ? [
          ...new Set(group.flatMap(({ date }) => date?.slice(0, 4) ?? [])),
        ].sort()
      : null,
  });

  const shareOf = (currency: string): PaidShare | null => {
    const group = kinds.get(currency);
    if (!group) return null;
    const zero = { currency, value: '0' };
    const [awarded] = sums(group.flatMap((a) => publishedAmount(a) ?? []));
    const [paid] = sums([zero, ...group.flatMap(({ reached }) => reached!)]);
    const fraction = fractionOf(paid.value, awarded.value);
    return fraction === null ? null : { ...named(group), fraction };
  };
  const reached = own.flatMap((award) => paidOf(award) ?? []);
  const notPublished = kinds.get('not published') ?? [];
  return {
    /** Newest first, as the API lists them. */
    earlier,
    awarded: sums(amounts),
    /** The awards in `awarded`. */
    counted: amounts.length,
    shared: earlier.length - own.length,
    notPublished: own.length - amounts.length,
    paid: sums(reached).map((sum) => ({
      ...sum,
      share: shareOf(sum.currency),
    })),
    paymentsNotPublished: notPublished.length ? named(notPublished) : null,
    /** Awards with payments that are in no percentage. */
    notCompared: kinds.get('other')?.length ?? 0,
  };
}
export type TreasuryRecord = ReturnType<typeof treasuryRecord>;

export type FundedBefore = AwardWork & { award: WorkAward };
/** Work linked to this action and to an earlier award. Both links have to be confirmed to say so. */
export function fundedBefore(
  work: EntityBodyOfWork,
  earlier: readonly WorkAward[],
  action: string,
): FundedBefore[] {
  const workOf = workByAward(work);
  const asked = workOf(treasuryAction(action));
  return earlier.flatMap((award) =>
    workOf(award).flatMap((item) => {
      const here = asked.find(
        ({ id, app }) => id === item.id && app === item.app,
      );
      if (!here) return [];
      const confirmed = [here, item].every(({ link }) => link === 'confirmed');
      return [
        {
          ...item,
          link: confirmed ? 'confirmed' : 'suggested',
          award,
        } as const,
      ];
    }),
  );
}
