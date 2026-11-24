import { describe, expect, test, vi } from 'vitest';
import { createTranslator } from 'next-intl';
import { locales } from '@/constants/locales';

vi.mock('next-intl/server', () => ({
  getRequestConfig: (factory: unknown) => factory,
}));
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NOT_FOUND');
  },
}));
import getConfig from '@/i18n/request';

describe('server locale request configuration', () => {
  test.each(locales.variants)(
    '%s has usable messages and locale-aware named formats',
    async (locale) => {
      const config = await getConfig({
        requestLocale: Promise.resolve(locale),
      });
      expect(config.locale).toBe(locale);
      expect(config.timeZone).toBe('UTC');
      expect(config.formats?.number?.adaCompact).toEqual({
        notation: 'compact',
        maximumFractionDigits: 2,
      });
      const t = createTranslator({ ...config, namespace: 'shell' });
      expect(t('home')).not.toBe('shell.home');
      expect(t('unknown')).toBe('This text is unavailable.');
    },
  );
  test('defaults missing locale to English but rejects invalid route locales', async () => {
    expect(
      (await getConfig({ requestLocale: Promise.resolve(undefined) })).locale,
    ).toBe('en');
    await expect(
      getConfig({ requestLocale: Promise.resolve('fr') }),
    ).rejects.toThrow('NOT_FOUND');
  });
});
