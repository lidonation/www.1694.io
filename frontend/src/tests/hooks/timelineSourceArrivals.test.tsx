import React from 'react';
import { afterEach, expect, test, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useGetDRepTimelineQuery } from '@/hooks/useGetDRepTimelineQuery';
import {
  getDRepTimeline,
  type TimelineRequestOptions,
} from '@/services/requests/getDRepTimeline';
import type { DRepTimelinePage } from '../../../types/drep-timeline';

vi.mock('@/context/authContext', () => ({
  useAuth: () => ({ isAuthenticated: false, accountInfo: null }),
}));
vi.mock('@/lib', () => ({ convertDrepPhraseToCIP105: (id: string) => id }));
vi.mock('@/services/requests/getDRepTimeline', () => ({
  getDRepTimeline: vi.fn(),
}));

let client: QueryClient;
afterEach(() => {
  client?.clear();
  vi.resetAllMocks();
});
function wrapper({ children }: { children: React.ReactNode }) {
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
const at = (epoch: number, second: number) =>
  new Date(
    Date.UTC(2026, 0, 1) + epoch * 86_400_000 + second * 1000,
  ).toISOString();
const page = (
  origin: 'chain' | '1694.io',
  first: number,
  last: number,
  ids: [string, number, number][],
  extra: Partial<DRepTimelinePage> = {},
): DRepTimelinePage => ({
  epochs: Array.from({ length: first - last + 1 }, (_, i) => ({
    epochNo: first - i,
    items: ids
      .filter(([, epoch]) => epoch === first - i)
      .map(([id, epoch, second]) => ({
        id,
        origin,
        epochNo: epoch,
        timestamp: at(epoch, second),
      })),
  })),
  firstEpoch: first,
  lastEpoch: last,
  nextCursor: last > 600 ? String(last - 1) : null,
  prevCursor: null,
  hasActivity: true,
  matchingEventCount: ids.length,
  chainEpoch: 609,
  ...extra,
});
const ids = (result: { current: ReturnType<typeof useGetDRepTimelineQuery> }) =>
  result.current.epochs.flatMap((epoch) => epoch.items.map((item) => item.id));
function sources() {
  const held = {
    chain: Promise.withResolvers<DRepTimelinePage>(),
    site: Promise.withResolvers<DRepTimelinePage>(),
  };
  vi.mocked(getDRepTimeline).mockImplementation(
    (_id: string, options?: TimelineRequestOptions) =>
      held[options?.sources ?? 'chain'].promise,
  );
  return held;
}
const chainPage = page('chain', 609, 607, [
  ['vote-608', 608, 30],
  ['vote-607', 607, 0],
]);
const sitePage = page('1694.io', 609, 607, [['note-608', 608, 40]]);

test.each(['site first', 'chain first'] as const)(
  'starts both sources together and shows each as it arrives (%s), then in chronological slots',
  async (order) => {
    client = new QueryClient();
    const held = sources();
    const { result } = renderHook(() => useGetDRepTimelineQuery('drep'), {
      wrapper,
    });
    await waitFor(() => expect(getDRepTimeline).toHaveBeenCalledTimes(2));
    expect(
      vi.mocked(getDRepTimeline).mock.calls.map(([, o]) => o?.sources),
    ).toEqual(['chain', 'site']);
    expect(result.current.isInitialLoad).toBe(true);
    const [early, late] =
      order === 'site first'
        ? [[held.site, sitePage] as const, [held.chain, chainPage] as const]
        : [[held.chain, chainPage] as const, [held.site, sitePage] as const];
    await act(async () => early[0].resolve(early[1]));
    await waitFor(() => expect(result.current.isInitialLoad).toBe(false));
    expect(ids(result)).toEqual(
      early[1] === sitePage ? ['note-608'] : ['vote-608', 'vote-607'],
    );
    expect(result.current.pendingSources).toEqual([
      early[1] === sitePage ? 'chain' : 'site',
    ]);
    // Nothing is claimed empty while the other source is still loading.
    expect(result.current.firstPage?.emptyEpochs).toEqual([]);
    await act(async () => late[0].resolve(late[1]));
    await waitFor(() => expect(result.current.pendingSources).toEqual([]));
    expect(ids(result)).toEqual(['note-608', 'vote-608', 'vote-607']);
    expect(result.current.firstPage?.emptyEpochs).toEqual([609]);
  },
);

test('a failed source leaves the other visible, is reported, and a retry reads it again', async () => {
  client = new QueryClient();
  let chainFails = true;
  vi.mocked(getDRepTimeline).mockImplementation((_id, options) =>
    options?.sources === 'site'
      ? Promise.resolve(sitePage)
      : chainFails
        ? Promise.reject(new Error('503'))
        : Promise.resolve(chainPage),
  );
  const { result } = renderHook(() => useGetDRepTimelineQuery('drep'), {
    wrapper,
  });
  await waitFor(() => expect(result.current.failedSources).toEqual(['chain']));
  expect(ids(result)).toEqual(['note-608']);
  expect(result.current.isError).toBe(false);
  expect(result.current.firstPage?.emptyEpochs).toEqual([]);
  chainFails = false;
  await act(async () => void (await result.current.query.refetch()));
  await waitFor(() => expect(result.current.failedSources).toEqual([]));
  expect(ids(result)).toEqual(['note-608', 'vote-608', 'vote-607']);
});

test('both sources failing is a list error, never an empty history', async () => {
  client = new QueryClient();
  vi.mocked(getDRepTimeline).mockRejectedValue(new Error('503'));
  const { result } = renderHook(() => useGetDRepTimelineQuery('drep'), {
    wrapper,
  });
  await waitFor(() => expect(result.current.isError).toBe(true));
  expect(result.current.epochs).toEqual([]);
});

test('a source with a shorter window fills to the other, then pages only sources with more', async () => {
  client = new QueryClient();
  const short = page('chain', 609, 608, [['vote-608', 608, 0]]);
  const long = page('1694.io', 609, 604, [['note-604', 604, 0]], {
    nextCursor: null,
  });
  const fill = page('chain', 607, 604, [['vote-605', 605, 0]]);
  vi.mocked(getDRepTimeline).mockImplementation((_id, options) => {
    if (options?.sources === 'site') return Promise.resolve(long);
    return Promise.resolve(options?.throughEpoch === undefined ? short : fill);
  });
  const { result } = renderHook(() => useGetDRepTimelineQuery('drep'), {
    wrapper,
  });
  await waitFor(() =>
    expect(ids(result)).toEqual(['vote-608', 'vote-605', 'note-604']),
  );
  expect(getDRepTimeline).toHaveBeenLastCalledWith(
    'drep',
    expect.objectContaining({
      sources: 'chain',
      cursor: '607',
      throughEpoch: 604,
      loadDirection: 'older',
    }),
  );
  expect(result.current.nextCursor).toBe('603');
  vi.mocked(getDRepTimeline).mockClear();
  act(() => result.current.setCursor('603'));
  await waitFor(() => expect(getDRepTimeline).toHaveBeenCalledTimes(1));
  expect(vi.mocked(getDRepTimeline).mock.calls[0][1]).toMatchObject({
    sources: 'chain',
    cursor: '603',
  });
});

test('a failed gap fill reports the source without removing its already loaded entries', async () => {
  client = new QueryClient();
  const short = page('chain', 609, 608, [['vote-608', 608, 0]]);
  const long = page('1694.io', 609, 604, [['note-604', 604, 0]]);
  const fill = Promise.withResolvers<DRepTimelinePage>();
  let fail = true;
  vi.mocked(getDRepTimeline).mockImplementation((_id, options) => {
    if (options?.sources === 'site') return Promise.resolve(long);
    if (options?.throughEpoch === undefined) return Promise.resolve(short);
    return fail
      ? fill.promise
      : Promise.resolve(page('chain', 607, 604, [['vote-605', 605, 0]]));
  });
  const { result } = renderHook(() => useGetDRepTimelineQuery('drep'), {
    wrapper,
  });
  await waitFor(() => expect(ids(result)).toEqual(['vote-608', 'note-604']));
  await act(async () => fill.reject(new Error('503')));
  await waitFor(() => expect(result.current.failedSources).toEqual(['chain']));
  expect(ids(result)).toEqual(['vote-608', 'note-604']);
  expect(result.current.firstPage?.emptyEpochs).toEqual([]);
  fail = false;
  await act(async () => void (await result.current.query.refetch()));
  expect(result.current.failedSources).toEqual([]);
  expect(ids(result)).toEqual(['vote-608', 'vote-605', 'note-604']);
});
