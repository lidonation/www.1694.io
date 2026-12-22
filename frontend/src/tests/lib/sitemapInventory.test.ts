import { expect, test, vi } from 'vitest';
import { publicSitemapInventory, sitemapOrigin } from '@/lib/sitemapInventory';
import { getDirectoryPage } from '@/services/requests/getDirectoryPage';
import { getPublicDRep } from '@/services/requests/getPublicDRep';

vi.mock('@/services/requests/getMboGroups', () => ({
  getMboGroups: vi.fn(async () => [{ slug: 'pragma' }]),
}));

vi.mock('next/cache', () => ({ unstable_cache: (fn: unknown) => fn }));
vi.mock('@/services/requests/getDirectoryPage', () => ({
  getDirectoryPage: vi.fn(async () => ({
    data: [],
    totalItems: 0,
    totalPages: 0,
    currentPage: 1,
  })),
}));
vi.mock('@/services/requests/getPublicDRep', () => ({
  getPublicDRep: vi.fn(),
}));
vi.mock('@/services/requests/getEntityProfile', () => ({
  getEntitySlugs: vi.fn(async () => ['kijani-labs', '../not-a-slug']),
}));

test('cold requests coalesce and retry after rejection without reading session data', async () => {
  const origin = sitemapOrigin();
  expect(origin).toBe('https://www.1694.io');
  const first = publicSitemapInventory(origin);
  expect(publicSitemapInventory(origin)).toBe(first);
  const urls = await first;
  expect(urls).toHaveLength(28);
  expect(urls).toContain('https://www.1694.io/en/cardano-governance-surveys');
  expect(urls).toContain(
    'https://www.1694.io/en/cardano-treasury-funded-entities/kijani-labs',
  );
  expect(urls).toContain(
    'https://www.1694.io/en/cardano-treasury-funded-entities',
  );
  expect(getDirectoryPage).toHaveBeenCalledTimes(1);
  expect(getPublicDRep).not.toHaveBeenCalled();
  expect(vi.mocked(getDirectoryPage).mock.calls[0][0]).toMatchObject({
    page: 1,
    query: '',
    sort: 'voting_power',
    order: 'desc',
  });
  vi.mocked(getDirectoryPage).mockResolvedValueOnce(null);
  await expect(publicSitemapInventory(origin)).rejects.toThrow();
  expect(await publicSitemapInventory(origin)).toHaveLength(25);
});

test('the sitemap origin is the shared validated canonical origin', () => {
  vi.stubEnv('SITE_ORIGIN', 'https://staging.example.org/');
  expect(sitemapOrigin()).toBe('https://staging.example.org');
  vi.stubEnv('SITE_ORIGIN', 'http://www.1694.io');
  expect(() => sitemapOrigin()).toThrow('SITE_ORIGIN');
  vi.unstubAllEnvs();
});
