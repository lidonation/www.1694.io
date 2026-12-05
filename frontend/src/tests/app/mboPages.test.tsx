import { beforeEach, expect, test, vi } from 'vitest';
import fixture from '../../../cypress/fixtures/mbo-groups.json';
import * as directory from '@/app/[locale]/cardano-mbos-groups/page';
import * as detail from '@/app/[locale]/cardano-mbos-groups/[slug]/page';
const lookup = vi.hoisted(() => vi.fn());
vi.mock('@/services/requests/getMboGroups', () => ({ getMboGroups: lookup }));
vi.mock('next/navigation', async (original) => ({
  ...(await original<object>()),
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
}));
vi.mock('@/components/mbos/MboDirectory', () => ({ MboDirectory: () => null }));
vi.mock('@/components/mbos/MboDetail', () => ({ MboDetail: () => null }));
beforeEach(() => lookup.mockResolvedValue(fixture));
test('directory replaces the placeholder with its absolute title and a catalogue-backed frame', async () => {
  const metadata = await directory.generateMetadata({
    params: Promise.resolve({ locale: 'en' }),
    searchParams: Promise.resolve({
      q: 'Amaru',
      kind: 'group',
      role: 'recipient',
    }),
  });
  expect(metadata.title).toEqual({ absolute: 'MBOs & Groups · 1694.io' });
  expect(metadata.robots).toEqual({ index: false, follow: true });
  expect(await directory.default()).toBeTruthy();
});
test('detail renders known identities including PRAGMA and rejects unknown slugs rather than selecting another group', async () => {
  const params = Promise.resolve({ locale: 'en', slug: 'pragma' });
  expect((await detail.generateMetadata({ params })).title).toEqual({
    absolute: 'PRAGMA · MBOs & Groups · 1694.io',
  });
  expect(await detail.default({ params })).toBeTruthy();
  await expect(
    detail.default({
      params: Promise.resolve({ locale: 'en', slug: 'missing' }),
    }),
  ).rejects.toThrow('NEXT_NOT_FOUND');
  lookup.mockResolvedValue(undefined);
  expect((await detail.generateMetadata({ params })).robots.index).toBe(false);
});
