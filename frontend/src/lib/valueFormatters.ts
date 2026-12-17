import type {
  AdaContext,
  FormattingPreferences,
  AmountValue,
  InstantValue,
} from './valueFormatters.types';

const adaFormatters = new Map<string, Intl.NumberFormat>();

export function adaValue(
  value: AmountValue,
  locale: string,
  preference: FormattingPreferences['adaAmounts'],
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
): string | null {
  const date = instant(value);
  return date
    ? new Intl.DateTimeFormat(locale, {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        timeZone: 'UTC',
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
): string {
  const date = instant(value);
  if (!date) return '—';
  if (preference === 'date') return longDateValue(date, locale) ?? '—';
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

export function lovelaceAdaValue(value: AmountValue): string | null {
  if (value === null || value === undefined || !/^-?\d+$/.test(String(value)))
    return null;
  if (typeof value === 'number' && !Number.isSafeInteger(value)) return null;
  const raw = BigInt(value);
  const absolute = raw < BigInt(0) ? -raw : raw;
  return `${raw < BigInt(0) ? '-' : ''}${absolute / BigInt(1000000)}.${(absolute % BigInt(1000000)).toString().padStart(6, '0')}`;
}
