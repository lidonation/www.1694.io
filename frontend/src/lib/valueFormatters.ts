import type { Preferences } from '@/lib/preferences/types';
import type {
  AdaContext,
  AmountValue,
  InstantValue,
} from './valueFormatters.types';

export function adaValue(
  value: AmountValue,
  locale: string,
  preference: Preferences['adaAmounts'],
  context: AdaContext,
): string {
  if (value == null || value === '' || !Number.isFinite(Number(value)))
    return '—';
  const compact =
    context === 'headline' || (context === 'list' && preference === 'short');
  // Intl preserves decimal strings, unlike an intermediate Number conversion.
  return `₳\u00a0${new Intl.NumberFormat(locale, compact ? { notation: 'compact', maximumFractionDigits: 2 } : { minimumFractionDigits: 2, maximumFractionDigits: 6 }).format(value as number | bigint)}`;
}

export function instant(value: InstantValue): Date | null {
  if (value == null || value === '') return null;
  const normalized =
    typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value;
  const date = new Date(normalized);
  return Number.isFinite(date.getTime()) ? date : null;
}

export function dateValue(
  value: InstantValue,
  locale: string,
  preference: Preferences['dates'],
  now: number,
): string {
  const date = instant(value);
  if (!date) return '—';
  if (preference === 'date')
    return new Intl.DateTimeFormat(locale, {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(date);
  const seconds = (date.getTime() - now) / 1000;
  const units = [
    ['year', 31536000],
    ['month', 2592000],
    ['day', 86400],
    ['hour', 3600],
    ['minute', 60],
    ['second', 1],
  ] as const;
  const [unit, size] =
    units.find(([, size]) => Math.abs(seconds) >= size) ??
    units[units.length - 1];
  return new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }).format(
    Math.round(seconds / size),
    unit,
  );
}

export function timeOfDayValue(
  value: InstantValue,
  locale: string,
  preference: Preferences['timeOfDay'],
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
