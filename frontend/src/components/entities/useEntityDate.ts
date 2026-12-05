'use client';

import { useLocale, useNow } from 'next-intl';
import { dateValue, instant, isCalendarDate } from '@/lib/valueFormatters';

/** A source date as "2 December 2026", kept as a calendar day where it is one. */
export function useEntityDate() {
  const locale = useLocale();
  const now = useNow();
  return (value: string) => {
    const date = instant(value);
    if (!date) throw new RangeError('Invalid entity date');
    return dateValue(
      isCalendarDate(value) ? value : date,
      locale === 'en' ? 'en-GB' : locale,
      'date',
      now.getTime(),
    );
  };
}
