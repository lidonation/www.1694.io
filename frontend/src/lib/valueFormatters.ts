import { adaValue } from '../../../packages/og-kit/src/format';
import type {
  AmountValue,
  FormattingPreferences,
  InstantValue,
  MoneyContext,
} from './valueFormatters.types';

// One implementation for the site and the OG renderer (#803).
export {
  adaValue,
  lovelaceAdaValue,
} from '../../../packages/og-kit/src/format';

/** Tokens such as USDM follow the number; ada and US dollars carry their own sign. */
export const isTokenCurrency = (currency: string | null) =>
  currency !== 'ADA' && currency !== 'USD';

// Building a formatter is slow and a table asks for hundreds. Keys are bounded by our locales.
const moneyFormatters = new Map<string, Intl.NumberFormat>();

/** An amount as text. A token's ticker is left to the caller, so it stays untranslated. */
export function moneyValue(
  value: AmountValue,
  {
    locale,
    context,
    currency = 'ADA',
    preference = 'full',
  }: {
    locale: string;
    context: MoneyContext;
    currency?: string | null;
    preference?: FormattingPreferences['adaAmounts'];
  },
): string {
  const ada = currency === 'ADA';
  if (ada && context !== 'plain' && context !== 'whole')
    return adaValue(value, locale, preference, context);
  // One rule for what is not an amount.
  if (adaValue(value, locale, 'full', 'signing') === '—') return '—';
  let maximumFractionDigits = ada ? 6 : 20;
  if (context === 'whole') maximumFractionDigits = 0;
  else if (context === 'headline') maximumFractionDigits = 2;
  const usd = currency === 'USD';
  const compact = context === 'headline';
  const key = `${locale}|${usd}|${compact}|${maximumFractionDigits}`;
  let formatter = moneyFormatters.get(key);
  if (!formatter) {
    formatter = new Intl.NumberFormat(locale, {
      // Cents show as "$1,234.50", but a round price stays "$1,234".
      ...(usd && {
        style: 'currency' as const,
        currency,
        trailingZeroDisplay: 'stripIfInteger' as const,
      }),
      ...(compact && { notation: 'compact' as const }),
      maximumFractionDigits,
    });
    moneyFormatters.set(key, formatter);
  }
  const number = formatter.format(value as number);
  return ada ? `₳\u00a0${number}` : number;
}

export function instant(value: InstantValue): Date | null {
  if (value === null || value === undefined || value === '') return null;
  const normalized =
    typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value;
  const date = new Date(normalized);
  return Number.isFinite(date.getTime()) ? date : null;
}

// A source read published with day precision (YYYY-MM-DD) carries no time of day.
export function isCalendarDate(value: InstantValue): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

/** Calendar date in UTC, e.g. "July 18, 2025"; null when the instant is invalid. */
export function longDateValue(
  value: InstantValue,
  locale: string,
  timeZone = 'UTC',
): string | null {
  const date = instant(value);
  return date
    ? new Intl.DateTimeFormat(locale, {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        timeZone,
      }).format(date)
    : null;
}

/** Long UTC date joined with no-break spaces so it never wraps; keeps an unparseable stamp as given. */
export function unbrokenLongDate(value: string, locale: string): string {
  return (longDateValue(value, locale) ?? value).replace(/\s/g, '\u00a0');
}

export function dateValue(
  value: InstantValue,
  locale: string,
  preference: FormattingPreferences['dates'],
  now: number,
  timeZone = 'UTC',
): string {
  const date = instant(value);
  if (!date) return '—';
  if (preference === 'date')
    return longDateValue(date, locale, timeZone) ?? '—';
  const calendar = isCalendarDate(value);
  // Compare calendar dates by UTC day so a midnight parse never reads as hours.
  const reference = calendar ? Math.floor(now / 86_400_000) * 86_400_000 : now;
  const seconds = (date.getTime() - reference) / 1000;
  const units = [
    ['year', 31536000],
    ['month', 2592000],
    ['day', 86400],
    ['hour', 3600],
    ['minute', 60],
    ['second', 1],
  ] as const;
  const [unit, size] =
    units.find(
      ([, size]) => Math.abs(seconds) >= size || (calendar && size === 86400),
    ) ?? units[units.length - 1];
  return new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }).format(
    Math.round(seconds / size),
    unit,
  );
}

export function timeOfDayValue(
  value: InstantValue,
  locale: string,
  preference: FormattingPreferences['timeOfDay'],
  zone = 'UTC',
): string {
  const date = instant(value);
  if (!date) return '—';
  const timeZone = preference === 'utc' ? 'UTC' : zone;
  return new Intl.DateTimeFormat(locale, {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone,
    timeZoneName: 'short',
  }).format(date);
}
