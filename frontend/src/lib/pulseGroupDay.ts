import { instant, isCalendarDate } from './valueFormatters';

/** A Pulse group's UTC calendar day, e.g. "7 July"; null for a malformed day. */
export function pulseGroupDay(day: string, locale: string): string | null {
  const date = isCalendarDate(day) ? instant(`${day}T00:00:00Z`) : null;
  if (!date) return null;
  // The Pulse design writes English days before the month, as en-GB does.
  return new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : locale, {
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  }).format(date);
}
