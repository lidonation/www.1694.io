import { afterEach, expect, test, vi } from 'vitest';
import { getPulseGroup } from '@/services/requests/getPulseGroup';
const item = {
  kind: 'delegation',
  id: '1',
  time: '1',
  cursor: 'c',
  drep: { id: 'alice', name: null },
  stakeAddress: 'stake1',
  amountAda: '123.456789',
};
afterEach(() => vi.unstubAllGlobals());
test('member requests use only day, DRep and the bounded page cursor, never credentials', async () => {
  const fetch = vi.fn().mockResolvedValue({
    ok: true,
    json: async () => ({ items: [item], nextCursor: null }),
  });
  vi.stubGlobal('fetch', fetch);
  const signal = new AbortController().signal;
  await getPulseGroup({
    day: '2026-07-07',
    drep: 'alice',
    cursor: 'opaque/+?',
    signal,
  });
  const [url, options] = fetch.mock.calls[0];
  const u = new URL(url, 'https://test');
  expect(u.pathname).toMatch(/misc\/activity\/groups\/2026-07-07$/);
  expect(Object.fromEntries(u.searchParams)).toEqual({
    limit: '10',
    drep: 'alice',
    cursor: 'opaque/+?',
  });
  expect(options).toMatchObject({
    credentials: 'omit',
    cache: 'no-store',
    redirect: 'error',
    signal,
  });
});
test.each([
  {
    items: [{ ...item, drep: { id: 'other', name: 'Other' } }],
    nextCursor: null,
  },
  { items: [{ ...item, amountAda: 'bad' }], nextCursor: null },
  { items: [{ ...item, kind: 'note' }], nextCursor: null },
  { items: [{ ...item, drep: null }], nextCursor: null },
  { items: Array(11).fill(item), nextCursor: null },
  { items: [item], nextCursor: 'same' },
  { items: [item], nextCursor: 42 },
])(
  'rejects malformed, cross-scope or looping member pages %#',
  async (page) => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: true, json: async () => page }),
    );
    await expect(
      getPulseGroup({
        day: '2026-07-07',
        drep: 'alice',
        cursor: 'same',
        signal: new AbortController().signal,
      }),
    ).rejects.toThrow('Invalid delegations');
  },
);
