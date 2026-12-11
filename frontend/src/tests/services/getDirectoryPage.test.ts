import { afterEach, expect, test, vi } from 'vitest';
import { getDirectoryPage } from '@/services/requests/getDirectoryPage';
import { parseDirectoryState } from '@/lib/directory';
vi.mock('@/constants/urls', () => ({
  urls: { baseServerUrl: 'http://seed.test/api' },
}));
afterEach(() => vi.unstubAllGlobals());
const seed = {
  data: [{ view: 'drep1seed', given_name: 'Ada Lovelace' }],
  totalItems: 1,
  currentPage: 1,
  totalPages: 1,
};
test('public server fetch uses the list API contract without cookies or browser state', async () => {
  const fetcher = vi
    .fn()
    .mockResolvedValue({ ok: true, json: async () => seed });
  vi.stubGlobal('fetch', fetcher);
  expect(
    await getDirectoryPage(
      parseDirectoryState({
        s: 'lovelace',
        page: '2',
        sort: 'votes',
        order: 'asc',
        on_chain: 'inactive',
        campaign: 'claimed',
        include_retired: 'true',
        type: 'has_script',
      }),
    ),
  ).toEqual(seed);
  const [url, options] = fetcher.mock.calls[0];
  expect(String(url)).toBe(
    'http://seed.test/api/dreps?s=lovelace&page=2&sort=votes&order=asc&onChainStatus=inactive&campaignStatus=claimed&includeRetired=true&type=has_script',
  );
  expect(options).toMatchObject({
    cache: 'no-store',
    redirect: 'error',
    headers: { Accept: 'application/json' },
  });
  expect(options.credentials).toBeUndefined();
});
test.each([
  null,
  { ...seed, totalItems: -1 },
  { ...seed, data: [{ given_name: 'no id' }] },
])('malformed response is unavailable, not zero matches', async (body) => {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue({ ok: true, json: async () => body }),
  );
  expect(await getDirectoryPage(parseDirectoryState({}))).toBeNull();
});
test('network failure and HTTP errors retain an honest unavailable state', async () => {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
  expect(await getDirectoryPage(parseDirectoryState({}))).toBeNull();
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false }));
  expect(await getDirectoryPage(parseDirectoryState({}))).toBeNull();
});
