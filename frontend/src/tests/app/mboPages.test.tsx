import { beforeEach, expect, test, vi } from 'vitest';
import fixture from '../../../cypress/fixtures/mbo-groups.json';
import { mboDetailFixture } from '../../../scripts/mbo-detail-fixture.mjs';
import * as directory from '@/app/[locale]/cardano-mbos-groups/page';
import * as detail from '@/app/[locale]/cardano-mbos-groups/[slug]/page';
const lookup = vi.hoisted(() => vi.fn());
const detailLookup = vi.hoisted(() => vi.fn());
vi.mock('@/services/requests/getMboGroups', () => ({ getMboGroups: lookup }));
vi.mock('@/services/requests/getMboGroupDetail', () => ({
  loadMboGroupDetail: detailLookup,
}));
vi.mock('next/navigation', async (original) => ({
  ...(await original<object>()),
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
}));
vi.mock('next-intl/server', () => ({
  getTranslations: async () => (key: string) => `mboRoutes.${key}`,
}));
vi.mock('@/components/mbos/MboDirectory', () => ({ MboDirectory: () => null }));
vi.mock('@/components/mbos/MboDetail', () => ({ MboDetail: () => null }));
beforeEach(() => {
  lookup.mockResolvedValue(fixture);
  detailLookup.mockImplementation(async (slug: string) => {
    const detail = mboDetailFixture(slug);
    return detail ? { status: 'ok', detail } : { status: 'not-found' };
  });
});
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
test('detail: an API 404 is the site not-found page; a failed read is a failure page, not another group', async () => {
  const params = Promise.resolve({ locale: 'en', slug: 'intersect' });
  detailLookup.mockResolvedValueOnce({ status: 'not-found' });
  await expect(detail.default({ params })).rejects.toThrow('NEXT_NOT_FOUND');
  detailLookup.mockResolvedValue({ status: 'failed' });
  const page = await detail.default({ params });
  expect(page.props.title).toBe('mboRoutes.failed');
  const metadata = await detail.generateMetadata({ params });
  // The title still names the group the directory knows; a failure is not indexed.
  expect(metadata.title).toEqual({
    absolute: 'Intersect · MBOs & Groups · 1694.io',
  });
  expect(metadata.robots.index).toBe(false);
  // With both reads down there is no name to invent.
  lookup.mockResolvedValue(undefined);
  expect((await detail.generateMetadata({ params })).title).toEqual({
    absolute: 'MBOs & Groups · 1694.io',
  });
});
test('detail asks for the cycle in the address once, and only a single value', async () => {
  const params = Promise.resolve({ locale: 'en', slug: 'intersect' });
  await detail.default({
    params,
    searchParams: Promise.resolve({ cycle: '2025-cardano-budget' }),
  });
  expect(detailLookup).toHaveBeenLastCalledWith(
    'intersect',
    '2025-cardano-budget',
  );
  await detail.default({
    params,
    searchParams: Promise.resolve({ cycle: ['a', 'b'] }),
  });
  expect(detailLookup).toHaveBeenLastCalledWith('intersect', undefined);
});
