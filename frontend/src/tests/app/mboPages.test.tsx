import { beforeEach, expect, test, vi } from 'vitest';
import fixture from '../../../cypress/fixtures/mbo-groups.json';
import { mboDetailFixture } from '../../../scripts/mbo-detail-fixture.mjs';
import * as directory from '@/app/[locale]/cardano-mbos-groups/page';
import * as detail from '@/app/[locale]/cardano-mbos-groups/[slug]/page';
import MboRouteStatus from '@/app/[locale]/mbo-route-status/page';
import { SiteNotFound } from '@/app/[locale]/not-found';
import { MboDetailFailure } from '@/components/mbos/MboDetailRecovery';
const lookup = vi.hoisted(() => vi.fn());
const detailLookup = vi.hoisted(() => vi.fn());
const ogHash = vi.hoisted(() =>
  vi.fn(async (): Promise<string | null> => null),
);
vi.mock('@/services/requests/ogImages', () => ({ getOgImageHash: ogHash }));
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
  ogHash.mockReset();
  ogHash.mockResolvedValue(null);
  lookup.mockResolvedValue(fixture);
  detailLookup.mockImplementation(async (slug: string) => {
    const detail = mboDetailFixture(slug);
    return detail ? { status: 'ok', detail } : { status: 'not-found' };
  });
});
async function groupContent(props: Parameters<typeof detail.default>[0]) {
  const page = await detail.default(props);
  const child = page.props.children;
  return child.type(child.props);
}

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
  expect(
    directory.default({
      params: Promise.resolve({ locale: 'en' }),
      searchParams: Promise.resolve({}),
    }),
  ).toBeTruthy();
});
test('detail renders known identities including PRAGMA and rejects unknown slugs rather than selecting another group', async () => {
  const params = Promise.resolve({ locale: 'en', slug: 'pragma' });
  expect((await detail.generateMetadata({ params })).title).toEqual({
    absolute: 'PRAGMA · MBOs & Groups · 1694.io',
  });
  expect(await detail.default({ params })).toBeTruthy();
  await expect(
    groupContent({
      params: Promise.resolve({ locale: 'en', slug: 'missing' }),
    }),
  ).rejects.toThrow('NEXT_NOT_FOUND');
  lookup.mockResolvedValue(undefined);
  expect((await detail.generateMetadata({ params })).robots.index).toBe(false);
});
test('detail: an API 404 is the site not-found page; a failed read is a failure page, not another group', async () => {
  const params = Promise.resolve({ locale: 'en', slug: 'intersect' });
  detailLookup.mockResolvedValueOnce({ status: 'not-found' });
  await expect(groupContent({ params })).rejects.toThrow('NEXT_NOT_FOUND');
  detailLookup.mockResolvedValue({ status: 'failed' });
  const page = await groupContent({ params });
  expect(page.type).toBe(MboDetailFailure);
  expect(page.props).toMatchObject({ slug: 'intersect', name: 'Intersect' });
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
test('a group linked to an entity shares its stored card; a standalone group keeps the branded one (#798)', async () => {
  const params = Promise.resolve({ locale: 'en', slug: 'intersect' });
  const standalone = await detail.generateMetadata({ params });
  expect(standalone.openGraph?.images).toEqual([
    expect.objectContaining({ url: '/og/1694-default.png' }),
  ]);
  expect(ogHash).not.toHaveBeenCalled();
  const base = mboDetailFixture('intersect');
  const linked = {
    ...base,
    identity: {
      variant: 'entity-linked',
      slug: base.identity.slug,
      name: base.identity.name,
      kind: base.identity.kind,
      kindLabel: base.identity.kindLabel,
      identitySource: base.identity.identitySource,
      entity: {
        slug: 'intersect-mbo',
        href: '/cardano-treasury-funded-entities/intersect-mbo',
      },
    },
  };
  detailLookup.mockResolvedValue({ status: 'ok', detail: linked });
  const pending = await detail.generateMetadata({ params });
  expect(ogHash).toHaveBeenCalledWith('funded-entity', 'intersect-mbo', 'en');
  expect(pending.openGraph?.images).toEqual([
    expect.objectContaining({ url: '/og/1694-default.png' }),
  ]);
  ogHash.mockResolvedValue('0123456789abcdef');
  const metadata = await detail.generateMetadata({ params });
  const card = {
    url: '/og/funded-entity/intersect-mbo/0123456789abcdef.png',
    width: 1200,
    height: 630,
    alt: 'Intersect',
  };
  expect(metadata.openGraph).toMatchObject({
    url: 'https://www.1694.io/en/cardano-mbos-groups/intersect',
    images: [card],
  });
  expect(metadata.twitter).toMatchObject({
    card: 'summary_large_image',
    images: [card],
  });
});
test('detail asks for the cycle in the address once, and only a single value', async () => {
  const params = Promise.resolve({ locale: 'en', slug: 'intersect' });
  await groupContent({
    params,
    searchParams: Promise.resolve({ cycle: '2025-cardano-budget' }),
  });
  expect(detailLookup).toHaveBeenLastCalledWith(
    'intersect',
    '2025-cardano-budget',
  );
  await groupContent({
    params,
    searchParams: Promise.resolve({ cycle: ['a', 'b'] }),
  });
  expect(detailLookup).toHaveBeenLastCalledWith('intersect', undefined);
});

test('the route status page names only a valid requested group, never the free-form path', async () => {
  const status = (query: Record<string, string | string[]>) =>
    MboRouteStatus({ searchParams: Promise.resolve(query) });
  const failed = await status({
    status: '503',
    path: '/en/cardano-mbos-groups/pragma',
    group: 'pragma',
  });
  expect(failed.type).toBe(MboDetailFailure);
  expect(failed.props).toMatchObject({ slug: 'pragma' });
  for (const query of [
    { status: '503', path: '/en/cardano-mbos-groups/Spoofed Name' },
    { status: '503', path: '/x', group: 'Not a group' },
    { status: '503', path: ['/a', '/b'], group: ['pragma', 'amaru'] },
  ]) {
    const page = await status(query);
    expect(page.type).toBe(SiteNotFound);
    expect(typeof page.props.pathname).toBe('string');
  }
});
