import { afterEach, expect, test, vi } from 'vitest';
import { createTranslator } from 'next-intl';
import en from '../../../messages/en.json';
import de from '../../../messages/de.json';
import { editorialMetadata } from '@/lib/editorialMetadata';
import { siteTitle } from '@/lib/brandMetadata';

vi.mock('next-intl/server', () => ({
  getTranslations: async ({ locale }: { locale: string }) =>
    createTranslator({ locale, messages: locale === 'de' ? de : en }),
}));
afterEach(() => vi.unstubAllEnvs());

test.each(['en', 'de'] as const)(
  'delivered %s pages have their own localized titles, descriptions and canonical',
  async (locale) => {
    const messages = locale === 'de' ? de : en;
    for (const [page, path, title, description] of [
      ['home', '', messages.homeOpening.title, messages.homeOpening.sentence],
      [
        'aboutDreps',
        '/dreps',
        messages.learn.aboutDreps.title,
        messages.learn.aboutDreps.lead,
      ],
      [
        'cip1694',
        '/learn/cip-1694',
        messages.learn.cip1694,
        messages.cipReader.subtitle,
      ],
    ] as const) {
      const meta = await editorialMetadata(locale, page);
      expect(meta.title).toEqual({ absolute: siteTitle(title) });
      expect(meta.description).toBe(description);
      expect(meta.alternates?.canonical).toBe(
        `https://www.1694.io/${locale}${path}`,
      );
    }
  },
);

test('document title strings retain Unicode and entities for framework escaping, never pre-escape', () => {
  expect(siteTitle('Über DReps & <Governance> 日本語')).toBe(
    'Über DReps & <Governance> 日本語 | 1694.io',
  );
});

test('unsupported locales cannot produce phantom canonical pages', async () => {
  await expect(editorialMetadata('xx', 'home')).rejects.toThrow();
});
