import type { MilestoneRow } from './treasuryTracking';

export const milestoneParts = [
  'paid',
  'paused',
  'unpaid',
  'cancelled',
] as const;
export type MilestonePart = (typeof milestoneParts)[number];

/** A milestone that was replaced is counted as the one that took its place. */
export const milestonePart = (
  state: MilestoneRow['state'],
): MilestonePart | null => {
  if (state === 'scheduled') return 'unpaid';
  return state === 'replaced' ? null : state;
};

/** Decimal amounts added exactly; they can be too long for a number. */
export function sumAmounts(amounts: readonly string[]): string {
  const places = Math.max(
    0,
    ...amounts.map((amount) => amount.split('.')[1]?.length ?? 0),
  );
  const total = amounts.reduce((sum, amount) => {
    const [whole, fraction = ''] = amount.split('.');
    return sum + BigInt(whole + fraction.padEnd(places, '0'));
  }, BigInt(0));
  if (!places) return String(total);
  const digits = String(total).padStart(places + 1, '0');
  const fraction = digits.slice(-places).replace(/0+$/, '');
  return digits.slice(0, -places) + (fraction && `.${fraction}`);
}

export interface MilestoneTotal {
  currency: string;
  parts: {
    part: MilestonePart;
    count: number;
    /** Share of this bar, from 0 to 100. */
    share: number;
    /** The bar's own currency first, then what its milestones pay beside it. */
    amounts: { asset: string; amount: string }[];
  }[];
}

/** One bar for each currency that milestones are paid in. */
export function milestoneTotals(
  rows: readonly MilestoneRow[],
): MilestoneTotal[] {
  const bars = new Map<string, MilestoneRow[]>();
  for (const row of rows) {
    if (!milestonePart(row.state)) continue;
    const currency = row.amounts[0].asset;
    bars.set(currency, [...(bars.get(currency) ?? []), row]);
  }
  return [...bars].map(([currency, inBar]) => {
    const parts = milestoneParts.flatMap((part) => {
      const own = inBar.filter((row) => milestonePart(row.state) === part);
      if (!own.length) return [];
      const paid = own.flatMap(({ amounts }) => amounts);
      const assets = [...new Set(paid.map(({ asset }) => asset))];
      return {
        part,
        count: own.length,
        amounts: assets.map((asset) => ({
          asset,
          amount: sumAmounts(
            paid.flatMap((each) => (each.asset === asset ? each.amount : [])),
          ),
        })),
      };
    });
    const whole = parts.reduce(
      (sum, { amounts }) => sum + Number(amounts[0].amount),
      0,
    );
    return {
      currency,
      parts: parts.map((part) => ({
        ...part,
        share: whole ? (Number(part.amounts[0].amount) / whole) * 100 : 0,
      })),
    };
  });
}

const NAME_LENGTH = 90;
/** The start of the first criterion, which is the only name a milestone has. */
export function firstCriterion(criteria: string | null | undefined) {
  const line = criteria
    ?.split('\n')
    .map((each) => each.replace(/^\s*(?:[-*•–]|\d+[.)])\s+/, '').trim())
    .find(Boolean);
  if (!line || line.length <= NAME_LENGTH) return line ?? null;
  const cut = line.slice(0, NAME_LENGTH);
  return `${cut.slice(0, cut.lastIndexOf(' ') + 1 || NAME_LENGTH).trimEnd()}…`;
}

const WEEK = 7 * 86_400_000;
/** The Mondays of a run of weeks. */
export const weekStarts = (firstWeek: string, count: number) =>
  Array.from({ length: count }, (_, index) =>
    new Date(Date.parse(firstWeek) + index * WEEK).toISOString().slice(0, 10),
  );
/** The Monday of the week that a moment falls in, in UTC. */
export function weekOf(moment: string) {
  const day = new Date(moment);
  day.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7));
  return day.toISOString().slice(0, 10);
}
