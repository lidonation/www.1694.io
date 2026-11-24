import { describe, expect, test } from 'vitest';
import { locales } from '@/constants/locales';
import { createLocaleFormatters, formatAda } from '@/i18n/formatters';

describe('next-intl shared formats', () => {
  test('compact ada preserves two decimal places for headline amounts', () => {
    const format = createLocaleFormatters('en');
    expect(formatAda(format, 5_214_880_112, { compact: true })).toBe(
      '₳\u00a05.21B',
    );
    expect(formatAda(format, 212_460_000, { compact: true })).toBe(
      '₳\u00a0212.46M',
    );
    expect(formatAda(format, 0)).toBe('₳\u00a00.00');
    expect(formatAda(format, -2_960_000)).toBe('₳\u00a0-2,960,000.00');
  });
  test.each(locales.variants)(
    '%s numbers, dates and ada use the active locale',
    (locale) => {
      const format = createLocaleFormatters(locale);
      expect(format.number(1234.56, 'decimal')).toBe(
        new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(
          1234.56,
        ),
      );
      const date = new Date('2026-07-08T23:45:00Z');
      expect(format.dateTime(date, 'date')).toBe(
        new Intl.DateTimeFormat(locale, {
          year: 'numeric',
          month: 'long',
          day: 'numeric',
          timeZone: 'UTC',
        }).format(date),
      );
      expect(formatAda(format, 5_214_880_112, { compact: true })).toBe(
        `₳\u00a0${new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 2 }).format(5_214_880_112)}`,
      );
    },
  );
  test('German uses decimal commas and Japanese uses its own compact units', () => {
    expect(formatAda(createLocaleFormatters('de'), 1234.56)).toBe(
      '₳\u00a01.234,56',
    );
    expect(
      formatAda(createLocaleFormatters('ja'), 5_214_880_112, { compact: true }),
    ).toContain('億');
  });
});
