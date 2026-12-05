import { afterEach, expect, test, vi } from 'vitest';
import { getEntitiesPage } from '@/services/requests/getEntitiesPage';
const page = {
  data: [],
  totalEntities: 0,
  totalItems: 0,
  totalPages: 0,
  currentPage: 1,
  itemsPerPage: 24,
  readAt: null,
  updatedAt: null,
  epoch: null,
  chainEpoch: null,
  stale: null,
};
afterEach(() => vi.unstubAllGlobals());
test('sends canonical URL state with a bounded, uncached public read', async () => {
  const fetcher = vi.fn(async () => new Response(JSON.stringify(page)));
  vi.stubGlobal('fetch', fetcher);
  await expect(
    getEntitiesPage({
      q: ' Ada & friends ',
      kind: 'company',
      profile: 'claimed',
      page: 1,
    }),
  ).resolves.toEqual(page);
  expect(fetcher.mock.calls[0]).toMatchObject([
    '/entities?q=Ada+%26+friends&kind=company&profile=claimed',
    {
      cache: 'no-store',
      redirect: 'error',
      headers: { Accept: 'application/json' },
    },
  ]);
});
test('failure and malformed pagination never become an empty successful list', async () => {
  for (const response of [
    new Response('', { status: 503 }),
    new Response(JSON.stringify({ ...page, currentPage: 2 })),
    new Response(JSON.stringify({ ...page, totalItems: 1 })),
    new Response('invalid'),
  ]) {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => response),
    );
    await expect(getEntitiesPage({ q: '', page: 1 })).rejects.toThrow();
  }
});
