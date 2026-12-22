import { createTranslator } from 'next-intl';
import { beforeEach, expect, test, vi } from 'vitest';
import { generateMetadata } from '@/app/[locale]/voters/[voterId]/layout';
import { normalizeStakeAddress } from '@/components/voters/voterPresentation';
import { OG_FALLBACK_IMAGE } from '@/lib/ogImage';
import en from '../../../messages/en.json';

const m = vi.hoisted(() => ({
  ogHash: vi.fn(async (): Promise<string | null> => null),
}));
vi.mock('@/services/requests/ogImages', () => ({ getOgImageHash: m.ogHash }));
vi.mock('next-intl/server', () => ({
  getTranslations: async ({ namespace }: { namespace?: string }) =>
    createTranslator({
      locale: 'en',
      messages: en,
      namespace: namespace as never,
    }),
}));

const HEX = `e1${'3c'.repeat(28)}`;
const ADDRESS = normalizeStakeAddress(HEX)!;
const HASH = 'a'.repeat(64);
const metadata = (voterId: string, locale = 'en') =>
  generateMetadata({ params: Promise.resolve({ locale, voterId }) });

beforeEach(() => m.ogHash.mockReset().mockResolvedValue(null));

test('points shared voter links at the stored image under its stake address', async () => {
  m.ogHash.mockResolvedValue(HASH);
  const result = await metadata(ADDRESS);
  expect(m.ogHash).toHaveBeenCalledWith('voter', ADDRESS, 'en');
  const image = `/og/voter/${ADDRESS}/${HASH}.png`;
  expect(result.openGraph?.images).toEqual([
    { url: image, width: 1200, height: 630, alt: ADDRESS },
  ]);
  expect(result.twitter?.images).toEqual([
    expect.objectContaining({ url: image }),
  ]);
  expect(result.openGraph?.url).toBe(
    `https://www.1694.io/en/voters/${ADDRESS}`,
  );
  // The page stays out of search; only its share card changes.
  expect(result.robots).toEqual({ index: false, follow: true });
  expect(result.title).toBe(en.voter.voter);
});

test('keys a hex address by its bech32 spelling, so one voter has one image', async () => {
  m.ogHash.mockResolvedValue(HASH);
  await metadata(HEX);
  expect(m.ogHash).toHaveBeenCalledWith('voter', ADDRESS, 'en');
});

test('uses the branded card until an image is stored', async () => {
  const result = await metadata(ADDRESS);
  expect(result.openGraph?.images).toEqual([OG_FALLBACK_IMAGE]);
});

test('asks for no image for something that is not a stake address', async () => {
  const result = await metadata('addr1notastakeaddress');
  expect(m.ogHash).not.toHaveBeenCalled();
  expect(result.openGraph).toBeUndefined();
  expect(result.robots).toEqual({ index: false, follow: true });
});
