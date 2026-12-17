import { describe, expect, test, vi } from 'vitest';
import {
  adaValue,
  dateValue,
  timeOfDayValue,
  instant,
  lovelaceAdaValue,
  isCalendarDate,
  unbrokenLongDate,
} from '@/lib/valueFormatters';

const date = '2026-07-08T14:02:00Z';
describe.each(['en', 'ja'])('%s preference-sensitive formatting', (locale) => {
  test.each(['full', 'short'] as const)(
    'ada %s, including signing precision',
    (preference) => {
      const exact = `₳\u00a0${new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 6 }).format(2960000.123456)}`;
      const full = `₳\u00a0${new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(2960000.123456)}`;
      const compact = `₳\u00a0${new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 2 }).format(2960000.123456)}`;
      expect(adaValue(2960000.123456, locale, preference, 'list')).toBe(
        preference === 'short' ? compact : full,
      );
      expect(adaValue(2960000.123456, locale, preference, 'headline')).toBe(
        compact,
      );
      expect(adaValue(2960000.123456, locale, preference, 'signing')).toBe(
        exact,
      );
      expect(adaValue(0, locale, preference, 'signing')).toContain(
        new Intl.NumberFormat(locale, { minimumFractionDigits: 2 }).format(0),
      );
    },
  );
  test.each(['date', 'relative'] as const)('date %s', (preference) => {
    const now = Date.parse(date) + 3 * 86400000;
    expect(dateValue(date, locale, preference, now)).toBe(
      preference === 'date'
        ? new Intl.DateTimeFormat(locale, {
            day: 'numeric',
            month: 'long',
            year: 'numeric',
            timeZone: 'UTC',
          }).format(new Date(date))
        : new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }).format(
            -3,
            'day',
          ),
    );
  });
  test('UTC suffix and named non-host local zone', () => {
    expect(timeOfDayValue(date, locale, 'utc', 'Asia/Tokyo')).toMatch(/UTC$/);
    const local = timeOfDayValue(date, locale, 'local', 'Asia/Tokyo');
    expect(local).toBe(
      new Intl.DateTimeFormat(locale, {
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
        timeZone: 'Asia/Tokyo',
        timeZoneName: 'short',
      }).format(new Date(date)),
    );
    expect(local).not.toBe(timeOfDayValue(date, locale, 'utc'));
  });
});
test('missing, invalid, and numeric millisecond inputs do not invent values', () => {
  for (const value of [null, undefined, '', 'bad', Infinity]) {
    expect(adaValue(value, 'en', 'full', 'list')).toBe('—');
    expect(instant(value)).toBeNull();
  }
  expect(adaValue('  ', 'en', 'full', 'list')).toBe('—');
  expect(instant(String(Date.parse(date)))?.toISOString()).toBe(
    '2026-07-08T14:02:00.000Z',
  );
  expect(adaValue('9007199254740993', 'en', 'full', 'signing')).toBe(
    '₳\u00a09,007,199,254,740,993.00',
  );
});

test.each([
  ['2429027.519648', 'en', '2,429,027.52'],
  ['2429027.519648', 'de', '2.429.027,52'],
  ['2429027', 'en', '2,429,027.00'],
  ['9007199254740993.125', 'en', '9,007,199,254,740,993.13'],
])(
  'full display formats %s in %s to two decimal places',
  (value, locale, expected) => {
    expect(adaValue(value, locale, 'full', 'list')).toBe(`₳\u00a0${expected}`);
  },
);

test('signing conversion preserves every lovelace without a Number round trip', () => {
  expect(lovelaceAdaValue('45000000000123456')).toBe('45000000000.123456');
  expect(lovelaceAdaValue('-1234567')).toBe('-1.234567');
  for (const value of ['', null, '1.2', Number.MAX_SAFE_INTEGER + 1])
    expect(lovelaceAdaValue(value)).toBeNull();
  for (let seed = 1; seed <= 64; seed++) {
    const units = BigInt(seed) * BigInt('703687441776543');
    const ada = lovelaceAdaValue(units)!;
    expect(BigInt(ada.replace('.', ''))).toBe(units);
    expect(adaValue(ada, 'en', 'short', 'signing')).not.toMatch(/[KMB]/);
  }
});

test('calendar dates keep day precision in relative and absolute formatting', () => {
  const now = Date.parse('2026-11-19T21:00:00Z');
  expect(isCalendarDate('2026-11-19')).toBe(true);
  expect(isCalendarDate('2026-11-19T00:00:00Z')).toBe(false);
  expect(dateValue('2026-11-19', 'en', 'relative', now)).toBe('today');
  expect(dateValue('2026-11-18', 'en', 'relative', now)).toBe('yesterday');
  expect(dateValue('2026-11-19', 'en', 'date', now)).toBe('November 19, 2026');
});

test.each(['en', 'de', 'ja', 'sw', 'zh', 'vi'])(
  '%s source read dates stay on one line and keep unparseable stamps',
  (locale) => {
    const formatted = unbrokenLongDate('2026-12-04', locale);
    // Only no-break spaces remain, so the date never wraps mid-way.
    expect(formatted).not.toMatch(/[^\S\u00a0]/);
    expect(formatted).toBe(
      new Intl.DateTimeFormat(locale, {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        timeZone: 'UTC',
      })
        .format(new Date('2026-12-04'))
        .replace(/\s/g, '\u00a0'),
    );
    expect(unbrokenLongDate('read at source', locale)).toBe(
      'read\u00a0at\u00a0source',
    );
  },
);

test('ADA formatters reuse locale and precision options without caching amounts', async () => {
  vi.resetModules();
  const { adaValue: format } = await import('@/lib/valueFormatters');
  const constructor = vi.spyOn(Intl, 'NumberFormat');
  try {
    for (let index = 0; index < 24; index++) {
      expect(format(String(index), 'en', 'full', 'list')).toContain(
        `${index}.00`,
      );
      format(index, 'en', 'short', 'list');
      format(index, 'en', 'full', 'headline');
      format(index, 'en', 'short', 'signing');
    }
    expect(constructor).toHaveBeenCalledTimes(3);
    expect(format('9007199254740993.125', 'en', 'full', 'list')).toBe(
      '₳\u00a09,007,199,254,740,993.13',
    );
    expect(format('1.123456', 'en', 'short', 'signing')).toBe(
      '₳\u00a01.123456',
    );
    expect(format('1.123456', 'de', 'short', 'signing')).toBe(
      '₳\u00a01,123456',
    );
    expect(constructor).toHaveBeenCalledTimes(4);
    expect(format(null, 'en', 'full', 'list')).toBe('—');
    expect(format('bad', 'en', 'full', 'list')).toBe('—');
    expect(constructor).toHaveBeenCalledTimes(4);
  } finally {
    constructor.mockRestore();
  }
});

test('ADA formatter retention is bounded even when many locale variants are requested', async () => {
  vi.resetModules();
  const { adaValue: format } = await import('@/lib/valueFormatters');
  const constructor = vi.spyOn(Intl, 'NumberFormat');
  try {
    for (let index = 1; index <= 33; index++) {
      format(1, `en-${String(index).padStart(3, '0')}`, 'full', 'list');
    }
    expect(constructor).toHaveBeenCalledTimes(33);
    format(2, 'en-033', 'full', 'list');
    expect(constructor).toHaveBeenCalledTimes(33);
    format(3, 'en-001', 'full', 'list');
    expect(constructor).toHaveBeenCalledTimes(34);
  } finally {
    constructor.mockRestore();
  }
});
