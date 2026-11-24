import { describe, expect, test } from 'vitest';
import { locales, isLocale } from '@/constants/locales';
import { routing } from '@/i18n/routing';

describe('locale contract', () => {
  test('has the six supported locales and no language cookie', () => {
    expect(locales.variants).toEqual(['en', 'de', 'ja', 'sw', 'zh', 'vi']);
    expect(routing.locales).toEqual(locales.variants);
    expect(routing.defaultLocale).toBe('en');
    expect(routing.localeCookie).toBe(false);
    expect(routing.localeDetection).toBe(false);
  });
  test('accepts only complete supported locale segments', () => {
    for (const locale of locales.variants) expect(isLocale(locale)).toBe(true);
    for (const value of ['fr', 'enough', 'de-DE', '', null, 7]) {
      expect(isLocale(value)).toBe(false);
    }
  });
});
