import { afterEach, expect, test, vi } from 'vitest';
import { getPulse, getPulseOpening } from '@/services/requests/getPulse';
const page = {
  items: [],
  updatedGroups: [],
  headCursor: null,
  nextCursor: null,
  prevCursor: null,
  count: 0,
  relocated: false,
};
afterEach(() => vi.unstubAllGlobals());
test('page/head reads preserve scoped filters, direction, grouping, and exclude identity and caches', async () => {
  const fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => page });
  vi.stubGlobal('fetch', fetch);
  await getPulse({
    cursor: 'next',
    direction: 'newer',
    filters: { category: 'va', type: 'info_action', action: 'a#0' },
    head: true,
  });
  const [url, options] = fetch.mock.calls[0];
  const query = new URL(url, 'https://example.test').searchParams;
  expect(url).toContain('/misc/activity/head?');
  expect(Object.fromEntries(query)).toEqual({
    limit: '24',
    groupSmallDelegations: 'true',
    category: 'va',
    type: 'info_action',
    action: 'a#0',
    cursor: 'next',
    loadDirection: 'newer',
  });
  expect(options).toMatchObject({
    credentials: 'omit',
    cache: 'no-store',
    redirect: 'error',
  });
  expect(options.headers).toEqual({ Accept: 'application/json' });
});
test('a malformed at opens latest server-side and a valid shared anchor is fetched inclusively', async () => {
  const fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => page });
  vi.stubGlobal('fetch', fetch);
  expect((await getPulseOpening({}, '<bad>')).page).toEqual(page);
  expect(fetch.mock.calls[0][0]).not.toContain('at=');
  const at = btoa(
    JSON.stringify({
      v: 1,
      scope: 'grouped:all',
      position: { time: '1', kind: 'note', id: 'id' },
    }),
  ).replace(/=/g, '');
  expect((await getPulseOpening({}, at)).at).toBe(at);
  expect(fetch.mock.calls[1][0]).toContain(`at=${at}`);
});
test('an incompatible valid-shaped anchor falls back to latest without leaking SSR failure', async () => {
  const at = btoa(
    JSON.stringify({
      v: 1,
      scope: 'old',
      position: { time: '1', kind: 'note', id: 'id' },
    }),
  ).replace(/=/g, '');
  const fetch = vi
    .fn()
    .mockResolvedValueOnce({ ok: false })
    .mockResolvedValueOnce({ ok: true, json: async () => page });
  vi.stubGlobal('fetch', fetch);
  const result = await getPulseOpening({}, at);
  expect(result.at).toBeUndefined();
  expect(result.page).toEqual(page);
  expect(fetch).toHaveBeenCalledTimes(2);
});
test('unavailable SSR yields an unseeded client retry, never a fake empty successful page', async () => {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
  expect(await getPulseOpening({})).toEqual({ at: undefined });
});
test('a page whose rows lack a sortable position is rejected as unavailable, not rendered', async () => {
  const valid = {
    id: '1',
    kind: 'note',
    time: '1700000000000001',
    cursor: 'c1',
  };
  for (const broken of [
    { ...valid, time: 'not-a-number' },
    { ...valid, kind: 'unknown' },
    { ...valid, cursor: 7 },
    null,
  ]) {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ ...page, items: [valid, broken] }),
      }),
    );
    await expect(getPulse()).rejects.toThrow('Invalid activity');
  }
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ ...page, items: [valid], updatedGroups: [valid] }),
    }),
  );
  await expect(getPulse()).resolves.toMatchObject({ items: [valid] });
});
