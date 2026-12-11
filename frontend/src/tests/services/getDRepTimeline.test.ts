import { expect, test, vi } from 'vitest';
import { getDRepTimeline } from '@/services/requests/getDRepTimeline';
const { get } = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock('@/services/axiosInstance', () => ({ default: { get } }));
test('sends only timeline options, translates URL chips, and never serializes missing cursors or reader keys', async () => {
  get.mockResolvedValue({ data: { epochs: [] } });
  const controller = new AbortController();
  await getDRepTimeline('drep', {
    filterValues: ['va,d', 'n'],
    signal: controller.signal,
  });
  const [, config] = get.mock.calls[0];
  const params = new URLSearchParams(config.params);
  expect(params.getAll('filterValues')).toEqual([
    'voting_activity',
    'delegation',
    'note',
  ]);
  expect([...params.keys()]).toEqual([
    'minItems',
    'loadDirection',
    'filterValues',
    'filterValues',
    'filterValues',
  ]);
  expect(config.signal).toBe(controller.signal);
  expect(params.toString()).not.toMatch(/stakeKey|undefined|null/);
});
test('drops unknown URL chips instead of failing the whole timeline with a 400', async () => {
  get.mockClear();
  get.mockResolvedValue({ data: { epochs: [] } });
  await getDRepTimeline('drep', { filterValues: ['va,stale', 'delegation'] });
  const [, config] = get.mock.calls[0];
  expect(new URLSearchParams(config.params).getAll('filterValues')).toEqual([
    'voting_activity',
    'delegation',
  ]);
});

test('anonymous reads omit cookies even on same-origin API URLs during a pending logout', async () => {
  const fetch = vi
    .fn()
    .mockResolvedValue(
      Response.json({ epochs: [], nextCursor: null, prevCursor: null }),
    );
  vi.stubGlobal('fetch', fetch);
  try {
    await getDRepTimeline('drep', {
      anonymous: true,
      cursor: '590',
      filterValues: ['n'],
    });
    expect(fetch).toHaveBeenCalledOnce();
    const [url, options] = fetch.mock.calls[0];
    expect(options).toMatchObject({ credentials: 'omit', cache: 'no-store' });
    expect(url).toContain('cursor=590');
    expect(url).not.toMatch(/stakeKey|anonymous/);
  } finally {
    vi.unstubAllGlobals();
  }
});

test('anonymous reads still combine the query signal with a timeout where AbortSignal.any is missing', async () => {
  const fetch = vi
    .fn()
    .mockResolvedValue(
      Response.json({ epochs: [], nextCursor: null, prevCursor: null }),
    );
  vi.stubGlobal('fetch', fetch);
  const any = AbortSignal.any;
  Reflect.deleteProperty(AbortSignal, 'any');
  try {
    const controller = new AbortController();
    await getDRepTimeline('drep', {
      anonymous: true,
      signal: controller.signal,
    });
    const [, options] = fetch.mock.calls[0];
    expect(options.signal.aborted).toBe(false);
    controller.abort();
    expect(options.signal.aborted).toBe(true);
  } finally {
    AbortSignal.any = any;
    vi.unstubAllGlobals();
  }
});

test('anonymous reads reject a response without an epoch list instead of crashing the feed', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue(Response.json({ message: 'maintenance' })),
  );
  try {
    await expect(getDRepTimeline('drep', { anonymous: true })).rejects.toThrow(
      'Invalid timeline',
    );
  } finally {
    vi.unstubAllGlobals();
  }
});
