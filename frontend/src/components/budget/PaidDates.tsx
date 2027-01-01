'use client';
import { DateValue } from '@/components/formatting/Values';
import { usePreferences } from '@/hooks/usePreferences';

/** The day of a payment before governance, or its first and last day. */
export function PaidDates({ first, last }: { first: string; last: string }) {
  const { preferences } = usePreferences();
  const day = (time: string) => time.slice(0, 10);
  // The days of one epoch are the same relative date, such as "5 years ago".
  const oneDate = preferences.dates === 'relative' || day(first) === day(last);
  return (
    <>
      <DateValue value={day(first)} hideEpoch />
      {!oneDate && (
        <>
          {' – '}
          <DateValue value={day(last)} hideEpoch />
        </>
      )}
    </>
  );
}
