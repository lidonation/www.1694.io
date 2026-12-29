'use client';

import { useMoneyText } from '@/components/formatting/Values';
import { lovelaceAdaValue } from '@/lib/valueFormatters';

/** Whole ada, as the Donations table and the naming dialogs show amounts. */
export const wholeAda = (lovelace: string) =>
  ({ lovelace, context: 'whole' }) as const;

/** The same amount as text, for accessible names. */
export function useWholeAdaText() {
  const text = useMoneyText();
  return (lovelace: string) => text(lovelaceAdaValue(lovelace), 'whole');
}

export const shortHash = (value: string) =>
  value.length > 16 ? `${value.slice(0, 8)}…${value.slice(-6)}` : value;

export const shortAddress = (value: string, head = 12, tail = 5) =>
  value.length > head + tail + 3
    ? `${value.slice(0, head)}…${value.slice(-tail)}`
    : value;
