'use client';

import { useMemo } from 'react';
import { useLocale } from 'next-intl';
import { lovelaceAdaValue } from '@/lib/valueFormatters';

/** Whole ada, as the Donations table and the naming dialogs show amounts. */
export function useWholeAda() {
  const locale = useLocale();
  const whole = useMemo(
    () => new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }),
    [locale],
  );
  return (lovelace: string) => {
    const ada = lovelaceAdaValue(lovelace);
    // Intl formats decimal strings exactly, without an intermediate Number.
    return ada === null
      ? '—'
      : `₳\u00a0${whole.format(ada as unknown as number)}`;
  };
}

export const shortHash = (value: string) =>
  value.length > 16 ? `${value.slice(0, 8)}…${value.slice(-6)}` : value;

export const shortAddress = (value: string, head = 12, tail = 5) =>
  value.length > head + tail + 3
    ? `${value.slice(0, head)}…${value.slice(-tail)}`
    : value;
