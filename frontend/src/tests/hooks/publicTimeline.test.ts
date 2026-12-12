import { afterEach, expect, test, vi } from 'vitest';
import { getPublicTimeline } from '@/services/requests/getPublicTimeline';
vi.mock('@/constants/urls', () => ({
  urls: { baseServerUrl: 'https://api.example.test' },
}));
vi.mock('@/lib/profileRoute', () => ({ profileLookupId: (id: string) => id }));
afterEach(() => vi.unstubAllGlobals());
const page = (
  epoch: number,
  items: Record<string, unknown>[] = [{ id: `event-${epoch}` }],
) => ({
  epochs: [{ epochNo: epoch, items }],
  nextCursor: '588',
  prevCursor: '594',
  chainEpoch: 594,
  firstEpoch: epoch,
  lastEpoch: epoch,
});
test('a normal opening does not wait for a merged anonymous response', async () => {
  const fetch = vi.fn().mockResolvedValue(Response.json(page(594)));
  vi.stubGlobal('fetch', fetch);
  expect(await getPublicTimeline('drep')).toEqual({});
  expect(fetch).not.toHaveBeenCalled();
});
test('server opening uses anonymous no-store transport, exact cursor and translated filters, never forwarding identity', async () => {
  const fetch = vi.fn().mockResolvedValue(
    Response.json(
      page(590, [
        { id: 'public', type: 'note', visibility: 'everyone' },
        { id: 'private', type: 'note', visibility: 'myself' },
      ]),
    ),
  );
  vi.stubGlobal('fetch', fetch);
  const result = await getPublicTimeline('drep', 'va,n', '590');
  const [href, options] = fetch.mock.calls[0];
  const url = new URL(href);
  expect(url.searchParams.get('cursor')).toBe('590');
  expect(url.searchParams.getAll('filterValues')).toEqual([
    'voting_activity',
    'note',
  ]);
  expect(options).toMatchObject({
    cache: 'no-store',
    credentials: 'omit',
    headers: { Accept: 'application/json' },
  });
  expect(JSON.stringify(options)).not.toMatch(/cookie|authorization|stakeKey/i);
  expect(result.page?.epochs[0].items.map((item) => item.id)).toEqual([
    'public',
  ]);
  expect(result.resolved).toBe('590');
});
test('unavailable epoch locates nearest later recorded epoch and seeds that exact older page', async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json(page(587, [])))
    .mockResolvedValueOnce(
      Response.json({
        ...page(590),
        epochs: [
          { epochNo: 590, items: [{ id: '590' }] },
          { epochNo: 588, items: [{ id: '588' }] },
        ],
      }),
    )
    .mockResolvedValueOnce(Response.json(page(588)));
  vi.stubGlobal('fetch', fetch);
  const result = await getPublicTimeline('drep', undefined, '587');
  expect(result.requested).toBe('587');
  expect(result.resolved).toBe('588');
  expect(result.page?.epochs[0].epochNo).toBe(588);
  expect(
    new URL(fetch.mock.calls[1][0]).searchParams.get('loadDirection'),
  ).toBe('newer');
  expect(new URL(fetch.mock.calls[2][0]).searchParams.get('cursor')).toBe(
    '588',
  );
});
test('upstream failure is not invented emptiness; invalid cursors are not sent', async () => {
  const fetch = vi.fn().mockRejectedValue(new Error('down'));
  vi.stubGlobal('fetch', fetch);
  expect(
    (await getPublicTimeline('drep', undefined, 'not-an-epoch')).page,
  ).toBeUndefined();
  expect(fetch).not.toHaveBeenCalled();
  expect(
    (await getPublicTimeline('drep', undefined, 'not-an-epoch')).requested,
  ).toBe('not-an-epoch');
});

test('a future cursor recovers from the API bounds error with a truthful latest-epoch fallback', async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(new Response('{}', { status: 400 }))
    .mockResolvedValueOnce(Response.json(page(594)));
  vi.stubGlobal('fetch', fetch);
  const result = await getPublicTimeline('drep', undefined, '999');
  expect(result.requested).toBe('999');
  expect(result.resolved).toBe('594');
  expect(result.page?.epochs[0].epochNo).toBe(594);
});

test('an automatic option ignores hand-edited Show categories in its anonymous server seed', async () => {
  const fetch = vi
    .fn()
    .mockResolvedValue(
      Response.json(page(590, [{ id: 'delegation', type: 'delegation' }])),
    );
  vi.stubGlobal('fetch', fetch);
  await getPublicTimeline('drep_always_abstain', 'va', '590');
  expect(
    new URL(fetch.mock.calls[0][0]).searchParams.getAll('filterValues'),
  ).toEqual(['delegation']);
});

test('every upstream read of one opening shares a single deadline, so a slow API cannot multiply the server wait', async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json(page(587, [])))
    .mockResolvedValueOnce(Response.json(page(590)))
    .mockResolvedValueOnce(Response.json(page(590)));
  vi.stubGlobal('fetch', fetch);
  await getPublicTimeline('drep', undefined, '587');
  expect(fetch).toHaveBeenCalledTimes(3);
  const signals = new Set(
    fetch.mock.calls.map(([, options]) => options.signal),
  );
  expect(signals.size).toBe(1);
});

test('an unreadable in-range cursor never seeds unrelated latest activity', async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(new Response('{}', { status: 400 }))
    .mockResolvedValueOnce(Response.json(page(594)));
  vi.stubGlobal('fetch', fetch);
  expect(await getPublicTimeline('drep', undefined, '590')).toEqual({
    requested: '590',
  });
});
