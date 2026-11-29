import { afterEach, describe, expect, test, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { useTranslations } from 'next-intl';
import { locales } from '@/constants/locales';
import english from '../../../messages/en.json';
import { getLocaleMessages, mergeMessages } from '@/i18n/messages';
import { IntlProvider } from '@/components/providers/IntlProvider';

function keys(value: object, prefix = ''): string[] {
  return Object.entries(value)
    .flatMap(([key, child]) => {
      const path = prefix ? `${prefix}.${key}` : key;
      return typeof child === 'string' ? [path] : keys(child, path);
    })
    .sort();
}
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe('message catalogs', () => {
  test.each(locales.variants)(
    '%s has the English key set with nonempty translations',
    async (locale) => {
      const catalog = (await import(`../../../messages/${locale}.json`))
        .default;
      const sourceKeys = keys(english);
      const catalogKeys = keys(catalog);
      expect({
        missing: sourceKeys.filter((key) => !catalogKeys.includes(key)),
        extra: catalogKeys.filter((key) => !sourceKeys.includes(key)),
      }).toEqual({ missing: [], extra: [] });
      for (const namespace of ['shell', 'home', 'learn', 'system', 'common']) {
        expect(catalog[namespace]).toBeDefined();
      }
      const messages = await getLocaleMessages(locale);
      expect(keys(messages)).toEqual(sourceKeys);
      expect(JSON.stringify(catalog)).not.toMatch(/:\s*"\s*"/);
    },
  );
  test.each(locales.variants.filter((locale) => locale !== 'en'))(
    '%s keeps a draft translation of the shared preference save warning',
    async (locale) => {
      const catalog = (await import(`../../../messages/${locale}.json`))
        .default;
      expect(catalog.shell.preferencesNotSaved).not.toBe(
        english.shell.preferencesNotSaved,
      );
    },
  );
  test('deep missing and empty keys fall back to English, retain translations and warn once in development', () => {
    vi.stubEnv('NODE_ENV', 'development');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const source = {
      common: {
        example: 'Hello, {name}',
        nested: { loading: 'Loading' },
        close: 'Close',
      },
    };
    const translated = {
      common: { nested: { loading: '' }, close: 'Schließen' },
    };
    const result = mergeMessages(source, translated, 'de');
    expect(result).toEqual({
      common: {
        example: 'Hello, {name}',
        nested: { loading: 'Loading' },
        close: 'Schließen',
      },
    });
    mergeMessages(source, translated, 'de');
    expect(warn).toHaveBeenCalledTimes(2);
    expect(source.common.nested.loading).toBe('Loading');
    expect(translated.common.nested.loading).toBe('');
  });
  test('production fallback is silent', () => {
    vi.stubEnv('NODE_ENV', 'production');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(
      mergeMessages({ common: { production: 'English fallback' } }, {}, 'vi'),
    ).toEqual({ common: { production: 'English fallback' } });
    expect(warn).not.toHaveBeenCalled();
  });
});

function Probe() {
  const t = useTranslations('common');
  return (
    <>
      <p>{t('greeting', { name: 'Amina' })}</p>
      <p>{t('notInEnglishEither')}</p>
    </>
  );
}

test('client interpolation works after English fallback, and unknown keys never leak to visitors', () => {
  vi.stubEnv('NODE_ENV', 'production');
  const messages = mergeMessages(
    { common: { greeting: 'Hello, {name}' } },
    {},
    'sw',
  );
  render(
    <IntlProvider locale="sw" messages={messages}>
      <Probe />
    </IntlProvider>,
  );
  expect(screen.getByText('Hello, Amina')).toBeInTheDocument();
  expect(
    screen.getByText(english.common.messageUnavailable),
  ).toBeInTheDocument();
  expect(
    screen.queryByText('common.notInEnglishEither'),
  ).not.toBeInTheDocument();
});
