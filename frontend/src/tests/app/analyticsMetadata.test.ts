import { afterEach, expect, test, vi } from 'vitest';
import { createTranslator } from 'next-intl';
import en from '../../../messages/en.json';
import { OG_FALLBACK_IMAGE } from '@/lib/ogImage';
import { getOgImageHash } from '@/services/requests/ogImages';
import { generateMetadata } from '@/app/[locale]/analytics/page';

vi.mock('next-intl/server', () => ({
  getTranslations: async ({ locale }: { locale: string }) =>
    createTranslator({ locale, messages: en }),
}));
vi.mock('@/services/requests/ogImages', () => ({
  getOgImageHash: vi.fn(async () => null),
}));
vi.mock('@/components/analytics/TreasuryAnalytics', () => ({
  TreasuryAnalytics: () => null,
}));
afterEach(() => vi.mocked(getOgImageHash).mockReset());

const params = Promise.resolve({ locale: 'en' });

test('analytics links its daily-rendered section card (#801)', async () => {
  vi.mocked(getOgImageHash).mockResolvedValue('0123456789abcdef');
  const meta = await generateMetadata({ params });
  expect(getOgImageHash).toHaveBeenCalledWith('section', 'analytics', 'en');
  expect(meta.openGraph).toMatchObject({
    url: 'https://www.1694.io/en/analytics',
    images: [
      expect.objectContaining({
        url: '/og/section/analytics/0123456789abcdef.png',
        width: 1200,
        height: 630,
      }),
    ],
  });
  expect(meta.twitter).toMatchObject({ card: 'summary_large_image' });
  expect(meta.robots).toEqual({ index: false, follow: true });
});

test('analytics uses the branded card until its image is rendered', async () => {
  vi.mocked(getOgImageHash).mockResolvedValue(null);
  const meta = await generateMetadata({ params });
  expect(meta.openGraph?.images).toEqual([OG_FALLBACK_IMAGE]);
});
