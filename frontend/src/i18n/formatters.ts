import { createFormatter, type Formats } from 'next-intl';
import type { Locale } from '@/constants/locales';

export const intlFormats = {
  number: {
    decimal: { maximumFractionDigits: 2 },
    adaFull: { minimumFractionDigits: 2, maximumFractionDigits: 2 },
    adaCompact: { notation: 'compact', maximumFractionDigits: 2 },
  },
  dateTime: {
    date: { year: 'numeric', month: 'long', day: 'numeric' },
  },
} satisfies Formats;

export function createLocaleFormatters(locale: Locale) {
  return createFormatter({ locale, formats: intlFormats, timeZone: 'UTC' });
}

export function formatAda(
  format: Pick<ReturnType<typeof createFormatter>, 'number'>,
  amount: number | bigint,
  { compact = false } = {},
) {
  return `₳\u00a0${format.number(amount, compact ? 'adaCompact' : 'adaFull')}`;
}
