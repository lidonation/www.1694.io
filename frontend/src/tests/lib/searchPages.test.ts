import { createTranslator } from 'next-intl';
import { expect, test } from 'vitest';
import { locales, type Locale } from '@/constants/locales';
import { getLocaleMessages } from '@/i18n/messages';
import { findPages } from '@/lib/globalSearchModels';
import type english from '../../../messages/en.json';

const searchIn = async (locale: Locale) => {
  const messages = (await getLocaleMessages(locale)) as typeof english;
  const t = createTranslator({ locale, messages, namespace: 'globalSearch' });
  return {
    title: messages.earlyTreasury.title,
    find: (query: string) => findPages(query, t),
  };
};

test.each(locales.variants)(
  'the treasury history is found in %s by the English terms and by its own title',
  async (locale) => {
    const { title, find } = await searchIn(locale);
    const page = expect.objectContaining({
      href: '/analytics/treasury-before-governance',
      title,
    });
    for (const query of [
      'MIR',
      'mir',
      'genesis keys',
      '  Genesis   KEY ',
      'Catalyst treasury',
      title,
    ])
      expect(find(query), query).toEqual([page]);
  },
);

test('it is found by the local words for the same things', async () => {
  for (const [locale, query] of [
    ['de', 'Genesis-Schlüssel'],
    ['de', 'schlüssel'],
    ['de', 'MIR Zertifikat'],
    ['ja', 'ジェネシスキー'],
    ['sw', 'funguo za genesis'],
    ['vi', 'khóa genesis'],
    ['zh', '创世密钥'],
    // Latin and Japanese or Chinese letters are often typed without a space.
    ['zh', 'MIR证书'],
    ['zh', 'Catalyst国库'],
    ['ja', 'MIR証明書'],
    ['ja', 'Catalystトレジャリー'],
  ] as const)
    expect((await searchIn(locale)).find(query), query).toHaveLength(1);
});

test('it stays out of searches for something else', async () => {
  const { find } = await searchIn('en');
  for (const query of [
    'Amir',
    'ir',
    'ada',
    'MIR hosky',
    'catalyst fund 9',
    '--',
  ])
    expect(find(query), query).toEqual([]);
});
