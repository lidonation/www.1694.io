import { afterEach, expect, test, vi } from 'vitest';
import {
  entitiesReadTimeoutMs,
  getEntitiesPage,
} from '@/services/requests/getEntitiesPage';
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
      sort: 'proposals',
      page: 1,
    }),
  ).resolves.toEqual(page);
  expect(fetcher.mock.calls[0]).toMatchObject([
    '/entities?q=Ada+%26+friends&kind=company&profile=claimed&sort=proposals',
    {
      cache: 'no-store',
      redirect: 'error',
      headers: { Accept: 'application/json' },
    },
  ]);
});
test('only the amount-awarded ranking, the default, gets the longer read budget', async () => {
  expect(entitiesReadTimeoutMs({ q: '', sort: 'name', page: 1 })).toBe(5_000);
  expect(entitiesReadTimeoutMs({ q: '', sort: 'proposals', page: 1 })).toBe(
    5_000,
  );
  expect(entitiesReadTimeoutMs({ q: '', page: 1 })).toBe(20_000);
  const timeout = vi.spyOn(AbortSignal, 'timeout');
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(JSON.stringify(page))),
  );
  await getEntitiesPage({ q: '', page: 1 });
  expect(timeout).toHaveBeenLastCalledWith(20_000);
  await getEntitiesPage({ q: '', sort: 'name', page: 1 });
  expect(timeout).toHaveBeenLastCalledWith(5_000);
  timeout.mockRestore();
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

const row = {
  slug: 'sample-entity',
  name: 'Sample entity',
  kind: 'company',
  status: 'unclaimed',
  logoAllowed: false,
  logo: null,
  governanceActionsCount: 0,
  offChainProposalsCount: 0,
  awarded: { kind: 'not published' },
};
test('rejects missing or extra rows even when pagination totals agree', async () => {
  for (const payload of [
    { ...page, totalEntities: 1, totalItems: 1, totalPages: 1 },
    { ...page, data: [row] },
    { ...page, data: [row], totalEntities: 25, totalItems: 25, totalPages: 2 },
  ]) {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify(payload))),
    );
    await expect(getEntitiesPage({ q: '', page: 1 })).rejects.toThrow(
      'Invalid entity pagination',
    );
  }
});
test('accepts a partial last page and an empty out-of-range page for URL correction', async () => {
  for (const [currentPage, data] of [
    [2, [row]],
    [3, []],
  ] as const) {
    const payload = {
      ...page,
      data,
      currentPage,
      totalEntities: 25,
      totalItems: 25,
      totalPages: 2,
    };
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify(payload))),
    );
    await expect(
      getEntitiesPage({ q: '', page: currentPage }),
    ).resolves.toEqual(payload);
  }
});

test('the table reads 50 rows a page and refuses a page of another size', async () => {
  const table = { view: 'table', q: '', page: 1 } as const;
  const payload = {
    ...page,
    data: Array.from({ length: 50 }, (_, i) => ({ ...row, slug: `row-${i}` })),
    itemsPerPage: 50,
    totalEntities: 60,
    totalItems: 60,
    totalPages: 2,
  };
  const fetcher = vi.fn(async () => new Response(JSON.stringify(payload)));
  vi.stubGlobal('fetch', fetcher);
  await expect(getEntitiesPage(table)).resolves.toEqual(payload);
  expect(fetcher).toHaveBeenCalledWith('/entities?limit=50', expect.anything());
  await expect(getEntitiesPage({ q: '', page: 1 })).rejects.toThrow(
    'Invalid entity pagination',
  );
  expect(entitiesReadTimeoutMs({ ...table, sort: 'last-award' })).toBe(20_000);
  expect(entitiesReadTimeoutMs({ ...table, sort: 'received' })).toBe(5_000);
});
