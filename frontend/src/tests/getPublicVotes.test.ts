import { afterEach, expect, test, vi } from 'vitest';
vi.mock('@/constants/urls', () => ({
  urls: { baseServerUrl: 'https://api.example/api' },
}));
import { getPublicVotes } from '@/services/requests/getPublicVotes';
const id = 'ab'.repeat(28);
const page = {
  data: [],
  currentPage: 3,
  totalItems: 11,
  totalPages: 3,
  itemsPerPage: 5,
  totals: null,
  totalsReason: 'registration_unavailable',
  updatedAt: null,
  epoch: null,
  chainEpoch: null,
};
afterEach(() => vi.unstubAllGlobals());
test('anonymous five-row filtered SSR, with no reader identity or cache', async () => {
  const fetcher = vi
    .fn()
    .mockResolvedValue({ ok: true, json: async () => page });
  vi.stubGlobal('fetch', fetcher);
  const result = await getPublicVotes(id, {
    page: 3,
    filters: { vote: 'yes' },
  });
  expect(result.page).toEqual(page);
  expect(fetcher.mock.calls[0][0]).toContain(
    'gov-actions-votes?page=3&perPage=5&vote=yes',
  );
  expect(fetcher.mock.calls[0][1]).toMatchObject({
    cache: 'no-store',
    credentials: 'omit',
    redirect: 'error',
    headers: { Accept: 'application/json' },
  });
});
test('target SSR consumes atomic locator page without a second list read', async () => {
  const location = {
    actionId: 'gov_action1target',
    found: true,
    currentPage: 3,
    itemsPerPage: 5,
    page,
  };
  const fetcher = vi
    .fn()
    .mockResolvedValue({ ok: true, json: async () => location });
  vi.stubGlobal('fetch', fetcher);
  const result = await getPublicVotes(id, {
    page: 9,
    filters: { vote: 'no' },
    action: location.actionId,
  });
  expect(result.location).toEqual(location);
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(fetcher.mock.calls[0][0]).toContain(
    '/locate?actionId=gov_action1target',
  );
});
test('only the verified vote-anchor endpoint supplies rationale excerpts', async () => {
  const rationale = {
    url: 'https://untrusted.example/a',
    hash: 'verified-hash',
  };
  const data = {
    ...page,
    data: [
      { vote: 'Yes', rationale },
      { vote: 'Yes', rationale },
      { vote: 'Did not vote', rationale },
    ],
  };
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce({ ok: true, json: async () => data })
    .mockResolvedValueOnce({
      ok: true,
      json: async () => ({ body: { comment: 'Verified' } }),
    });
  vi.stubGlobal('fetch', fetcher);
  const result = await getPublicVotes(id, { page: 1, filters: {} });
  expect(Object.values(result.rationales)).toEqual([
    { body: { comment: 'Verified' } },
  ]);
  expect(fetcher).toHaveBeenCalledTimes(2);
  expect(fetcher.mock.calls[1][0]).toContain(
    'https://api.example/api/dreps/vote-rationale?url=',
  );
});
test('failure and confirmed absence remain different; no invented summary', async () => {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('503')));
  expect(await getPublicVotes(id, { page: 1, filters: {} })).toEqual({
    request: 'page=1',
    rationales: {},
    failed: true,
  });
});
