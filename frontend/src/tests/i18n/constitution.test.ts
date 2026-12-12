import { createTranslator } from 'next-intl';
import { expect, test } from 'vitest';
import { locales, type Locale } from '@/constants/locales';
import de from '../../../messages/de.json';
import en from '../../../messages/en.json';
import ja from '../../../messages/ja.json';
import sw from '../../../messages/sw.json';
import vi from '../../../messages/vi.json';
import zh from '../../../messages/zh.json';

const catalogs = { en, de, ja, sw, zh, vi };
const countKeys = [
  'diffTotal',
  'diffFoldSections',
  'diffFoldParagraphs',
  'diffRest',
] as const;

function readerTranslator(locale: Locale) {
  return createTranslator({
    locale,
    messages: catalogs[locale],
    namespace: 'constitution.reader',
    onError: (error) => {
      throw error;
    },
  });
}

test.each(locales.variants)('%s formats Constitution counts', (locale) => {
  const t = readerTranslator(locale);
  const number = new Intl.NumberFormat(locale);
  for (const count of [0, 1, 225]) {
    expect(t('changedSections', { count })).toContain(number.format(count));
    expect(t('diffPosition', { current: 3, total: count })).toContain(
      number.format(count),
    );
    for (const key of countKeys) {
      const message = t(key, { count, total: count });
      if (locale !== 'de' || count !== 1)
        expect(message).toContain(number.format(count));
    }
  }
  // With the number stripped out, singular and plural grammar differs in these locales only.
  for (const key of countKeys) {
    const inflection = (count: number) =>
      t(key, { count, total: count }).replace(number.format(count), '');
    expect(inflection(0)).toEqual(inflection(225));
    expect(inflection(1) === inflection(225)).toBe(
      !['en', 'de', 'sw'].includes(locale),
    );
  }
});

test.each(locales.variants)(
  '%s link names start with their visible label',
  (locale) => {
    const t = readerTranslator(locale);
    for (const key of [
      'readThis',
      'actionLink',
      'compareWithInForce',
    ] as const) {
      const label = t(key);
      const name = t.markup(`${key}Named`, {
        v: 'Interim',
        name: (chunks) => chunks,
      });
      expect(name.slice(0, label.length)).toBe(label);
    }
  },
);
