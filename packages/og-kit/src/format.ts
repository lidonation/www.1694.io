/**
 * Number, ADA, percentage, epoch and threshold formatting shared by the site
 * and the OG renderer (#803), so a figure in a preview image reads exactly as
 * it does on the page. Pure and dependency-free: the frontend imports this
 * file directly and the queue backend gets a synced copy.
 */

export type AmountValue = number | bigint | string | null | undefined;
export type AdaAmountsPreference = 'full' | 'short';
export type AdaContext = 'list' | 'headline' | 'signing';

const adaFormatters = new Map<string, Intl.NumberFormat>();

/** `₳ 48.2M` (headline / short list) or `₳ 48,200,000.00`; `—` when not a number. */
export function adaValue(
  value: AmountValue,
  locale: string,
  preference: AdaAmountsPreference,
  context: AdaContext,
): string {
  if (
    value === null ||
    value === undefined ||
    (typeof value === 'string' &&
      !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(value)) ||
    !Number.isFinite(Number(value))
  )
    return '—';
  const compact =
    context === 'headline' || (context === 'list' && preference === 'short');
  const maximumFractionDigits = context === 'signing' ? 6 : 2;
  const key = JSON.stringify([locale, compact, maximumFractionDigits]);
  let formatter = adaFormatters.get(key);
  if (!formatter) {
    formatter = new Intl.NumberFormat(
      locale,
      compact
        ? { notation: 'compact', maximumFractionDigits: 2 }
        : { minimumFractionDigits: 2, maximumFractionDigits },
    );
    if (adaFormatters.size >= 32) {
      const oldest = adaFormatters.keys().next().value;
      if (oldest !== undefined) adaFormatters.delete(oldest);
    }
    adaFormatters.set(key, formatter);
  }
  // Intl preserves decimal strings, unlike an intermediate Number conversion.
  return `₳\u00a0${formatter.format(value as number | bigint)}`;
}

/** Whole lovelace as an ADA decimal string with six places; null when not an integer. */
export function lovelaceAdaValue(value: AmountValue): string | null {
  if (value === null || value === undefined || !/^-?\d+$/.test(String(value)))
    return null;
  if (typeof value === 'number' && !Number.isSafeInteger(value)) return null;
  const raw = BigInt(value);
  const absolute = raw < BigInt(0) ? -raw : raw;
  return `${raw < BigInt(0) ? '-' : ''}${absolute / BigInt(1000000)}.${(absolute % BigInt(1000000)).toString().padStart(6, '0')}`;
}

export type VotingPowerAmount = number | bigint | string | null | undefined;
export type VotingPowerSharePrecision = 'directory' | 'delegator';

/** Share of a total as a locale percentage, e.g. `31.6%`; `<0.01%` for dust, `—` when invalid. */
export function votingPowerShare(
  value: VotingPowerAmount,
  total: VotingPowerAmount,
  locale: string,
  precision: VotingPowerSharePrecision,
): string {
  const valid = (amount: VotingPowerAmount) =>
    amount !== null &&
    amount !== undefined &&
    (typeof amount !== 'string' ||
      /^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(amount)) &&
    Number.isFinite(Number(amount)) &&
    Number(amount) >= 0;
  if (!valid(value) || !valid(total) || Number(total) <= 0) return '—';
  const ratio = Number(value) / Number(total);
  if (!Number.isFinite(ratio)) return '—';
  const digits = precision === 'delegator' || ratio < 0.1 ? 2 : 1;
  const format = (number: number, decimals: number) =>
    new Intl.NumberFormat(locale, {
      style: 'percent',
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    }).format(number);
  if (ratio > 0 && ratio < 0.0001) return `<${format(0.0001, 2)}`;
  return format(ratio, ratio === 0 && precision === 'directory' ? 0 : digits);
}

/** A tally share on the API's 0–100 scale, one decimal: `62.4%`. */
export const tallyPercent = (value: number, locale: string) =>
  new Intl.NumberFormat(locale, {
    style: 'percent',
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }).format(value / 100);

/** A ratification threshold on the 0–100 scale, up to two decimals: `66.67%`. */
export const thresholdPercent = (value: number, locale: string) =>
  new Intl.NumberFormat(locale, {
    style: 'percent',
    maximumFractionDigits: 2,
  }).format(value / 100);

/** A share of a whole, to the whole percent a split legend prints: `58%`. */
export const wholePercent = (value: number, locale: string) =>
  new Intl.NumberFormat(locale, {
    style: 'percent',
    maximumFractionDigits: 0,
  }).format(value / 100);

/** A count with locale grouping: `1,318`; `—` when not a finite number. */
export const countValue = (value: number | null | undefined, locale: string) =>
  value === null || value === undefined || !Number.isFinite(value)
    ? '—'
    : new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(value);

/** An epoch number as the site writes it: no grouping, so `612` never reads `6,12`. */
export const epochValue = (epoch: number | null | undefined) =>
  epoch === null || epoch === undefined || !Number.isInteger(epoch) || epoch < 0
    ? '—'
    : String(epoch);

/**
 * The threshold to show for a tally row: the exact ledger value when known,
 * else the backend's hardcoded fallback (Conway genesis values). The backend
 * threshold service fills `fallbackThreshold` for every row that has a
 * threshold at all, so this is null only for info actions, DReps in
 * bootstrap and a no-confidence committee. Never use it for pass/fail.
 */
export function displayThreshold(
  row:
    | {
        threshold?: number | null;
        fallbackThreshold?: number | null;
      }
    | null
    | undefined,
): number | null {
  return row?.threshold ?? row?.fallbackThreshold ?? null;
}

/**
 * Where a threshold bar's fill ends and its mark sits, as 0–1 fractions of
 * the track. Only geometry is clamped; the figures shown stay as given, so a
 * 100%+ value still prints its real number.
 */
export function thresholdGeometry(
  yesPercentage: number | null | undefined,
  threshold: number | null | undefined,
): { fill: number; mark: number | null } {
  const clamp = (value: number) => Math.min(1, Math.max(0, value / 100));
  return {
    fill:
      yesPercentage === null ||
      yesPercentage === undefined ||
      !Number.isFinite(yesPercentage)
        ? 0
        : clamp(yesPercentage),
    mark:
      threshold === null ||
      threshold === undefined ||
      !Number.isFinite(threshold)
        ? null
        : clamp(threshold),
  };
}
