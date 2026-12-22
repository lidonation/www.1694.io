import { afterEach, expect, test, vi } from 'vitest';
import { createTranslator } from 'next-intl';
import en from '../../../messages/en.json';
import de from '../../../messages/de.json';
import { editorialMetadata } from '@/lib/editorialMetadata';
import { siteTitle } from '@/lib/brandMetadata';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { OG_FALLBACK_IMAGE, ogLearnImage } from '@/lib/ogImage';
import { getOgImageHash } from '@/services/requests/ogImages';

vi.mock('@/services/requests/ogImages', () => ({
  getOgImageHash: vi.fn(async () => null),
}));

vi.mock('next-intl/server', () => ({
  getTranslations: async ({ locale }: { locale: string }) =>
    createTranslator({ locale, messages: locale === 'de' ? de : en }),
}));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.mocked(getOgImageHash).mockReset();
});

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

test('home links its daily-rendered section card; learn pages use the fixed artwork (#801)', async () => {
  vi.mocked(getOgImageHash).mockImplementation(async (type, id) =>
    type === 'section' && id === 'home' ? 'a1b2c3d4e5f60718' : null,
  );
  const home = await editorialMetadata('en', 'home');
  expect(home.openGraph?.images).toEqual([
    expect.objectContaining({
      url: '/og/section/home/a1b2c3d4e5f60718.png',
      width: 1200,
      height: 630,
    }),
  ]);
  expect(home.twitter).toMatchObject({ card: 'summary_large_image' });
  for (const page of ['cip1694', 'constitution', 'aboutDreps'] as const) {
    for (const locale of ['en', 'ja'] as const) {
      const meta = await editorialMetadata(locale, page);
      const { absolute } = meta.title as { absolute: string };
      expect(meta.openGraph?.images).toEqual([ogLearnImage(locale, absolute)]);
    }
  }
  expect(getOgImageHash).toHaveBeenCalledTimes(1);
  expect(getOgImageHash).toHaveBeenCalledWith('section', 'home', 'en');
});

test('home falls back to the branded card until its image is rendered', async () => {
  vi.mocked(getOgImageHash).mockResolvedValue(null);
  const home = await editorialMetadata('en', 'home');
  expect(home.openGraph?.images).toEqual([OG_FALLBACK_IMAGE]);
});

test('the learn artwork ships as a static file', () => {
  const file = join(__dirname, '../../../public', ogLearnImage('en', '').url);
  expect(existsSync(file)).toBe(true);
});
