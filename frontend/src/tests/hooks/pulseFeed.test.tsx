import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { usePulseFeed } from '@/hooks/usePulseFeed';
import type { ActivityItem, ActivityPage } from '../../../types/activity';
const { get } = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock('@/services/requests/getPulse', () => ({ getPulse: get }));
const row = (id: string, time: string, extra = {}): ActivityItem => ({
  id,
  time,
  cursor: id,
  kind: 'note',
  timestamp: '2026-12-01T10:00:00Z',
  epoch: 594,
  drep: null,
  ...extra,
});
const page = (items: ActivityItem[], extra = {}): ActivityPage => ({
  items,
  nextCursor: null,
  prevCursor: null,
  headCursor: 'head',
  relocated: false,
  count: items.length,
  updatedGroups: [],
  epochs: [
    {
      epoch: 594,
      start: '2026-11-30T00:00:00Z',
      end: '2026-12-05T00:00:00Z',
      count: 12,
    },
  ],
  ...extra,
});
const filters = {};
const preserve = vi.fn();
afterEach(() => {
  vi.clearAllMocks();
  vi.useRealTimers();
});
test('loads both cursor ends independently, deduplicates and retries without losing the list', async () => {
  let resolveOlder!: (p: ActivityPage) => void;
  let resolveNewer!: (p: ActivityPage) => void;
  get.mockImplementation(
    ({ direction }) =>
      new Promise<ActivityPage>((resolve) => {
        if (direction === 'older') resolveOlder = resolve;
        else resolveNewer = resolve;
      }),
  );
  const { result } = renderHook(() =>
    usePulseFeed(
      filters,
      {
        page: page([row('middle', '2')], {
          nextCursor: 'older',
          prevCursor: 'newer',
        }),
      },
      false,
      preserve,
    ),
  );
  let a!: Promise<void>;
  let b!: Promise<void>;
  act(() => {
    a = result.current.request('older');
    b = result.current.request('newer');
    void result.current.request('older');
  });
  expect(get).toHaveBeenCalledTimes(2);
  await act(async () => {
    resolveOlder(page([row('old', '1'), row('middle', '2')]));
    await a;
  });
  await act(async () => {
    resolveNewer(page([row('new', '3')], { nextCursor: 'middle' }));
    await b;
  });
  expect(result.current.items.map((x) => x.id)).toEqual([
    'new',
    'middle',
    'old',
  ]);
  expect(result.current.prevCursor).toBeNull();
  expect(result.current.nextCursor).toBeNull();
  expect(preserve).toHaveBeenCalled();
  await act(async () => {
    await result.current.request('older');
    await result.current.request('newer');
  });
  expect(get).toHaveBeenCalledTimes(2);
});
test('a failed end retains entries and a manual retry recovers', async () => {
  get
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce(page([row('old', '1')]));
  const { result } = renderHook(() =>
    usePulseFeed(
      filters,
      { page: page([row('middle', '2')], { nextCursor: 'older' }) },
      false,
      preserve,
    ),
  );
  await act(async () => {
    await result.current.request('older');
  });
  expect(result.current.olderError).toBe(true);
  expect(result.current.items).toHaveLength(1);
  await act(async () => {
    await result.current.request('older');
  });
  expect(get).toHaveBeenCalledTimes(1);
  await act(async () => {
    await result.current.request('older', true);
  });
  expect(result.current.olderError).toBe(false);
  expect(result.current.items).toHaveLength(2);
});
test('held arrivals count once; changed group updates immediately and is retained on resume', async () => {
  const group = row('day', '1', { kind: 'delegation_group', count: 2 });
  get.mockResolvedValue(
    page([row('new', '3')], {
      updatedGroups: [{ ...group, count: 4 }],
      headCursor: 'head2',
    }),
  );
  const { result, rerender } = renderHook(
    ({ live }) =>
      usePulseFeed(
        filters,
        { page: page([row('middle', '2'), group]) },
        live,
        preserve,
      ),
    { initialProps: { live: false } },
  );
  await act(async () => {
    await result.current.request('head');
  });
  expect(result.current.waiting).toBe(1);
  expect(result.current.items.at(-1)?.count).toBe(4);
  rerender({ live: true });
  await waitFor(() => expect(result.current.items).toHaveLength(3));
  expect(result.current.items.at(-1)?.count).toBe(4);
  expect(result.current.waiting).toBe(0);
  expect(get.mock.calls[0][0]).toMatchObject({ head: true, cursor: 'head' });
});
test('head full counts do not double count a bounded backlog or repeated group updates', async () => {
  get
    .mockResolvedValueOnce(
      page([row('n3', '3')], { count: 3, headCursor: 'h2' }),
    )
    .mockResolvedValueOnce(
      page([row('n4', '4')], { count: 2, headCursor: 'h3' }),
    )
    .mockResolvedValueOnce(
      page([row('n5', '5')], { count: 1, headCursor: 'h4' }),
    );
  const { result } = renderHook(() =>
    usePulseFeed(filters, { page: page([row('n2', '2')]) }, false, preserve),
  );
  for (let i = 0; i < 3; i++) {
    await act(async () => {
      await result.current.request('head');
    });
    expect(result.current.waiting).toBe(3);
  }
});
test('latest replaces history, ignores a late older response, and never forwards the opening anchor', async () => {
  let resolveOld!: (p: ActivityPage) => void;
  get
    .mockImplementationOnce(
      () =>
        new Promise<ActivityPage>((r) => {
          resolveOld = r;
        }),
    )
    .mockResolvedValueOnce(page([row('latest', '9')]));
  const { result } = renderHook(() =>
    usePulseFeed(
      filters,
      {
        at: 'shared',
        page: page([row('middle', '2')], {
          nextCursor: 'old',
          prevCursor: 'new',
        }),
      },
      false,
      preserve,
    ),
  );
  let old!: Promise<void>;
  act(() => {
    old = result.current.request('older');
  });
  await act(async () => {
    await result.current.request('latest');
  });
  await act(async () => {
    resolveOld(page([row('old', '1')]));
    await old;
  });
  expect(result.current.items.map((x) => x.id)).toEqual(['latest']);
  expect(get.mock.calls[1][0].at).toBeUndefined();
});
test('changed groups outside the loaded slice are not inserted or counted as arrivals', async () => {
  get.mockResolvedValue(
    page([], {
      count: 0,
      updatedGroups: [
        row('unloaded-day', '1', { kind: 'delegation_group', count: 9 }),
      ],
    }),
  );
  const { result, rerender } = renderHook(
    ({ live }) =>
      usePulseFeed(
        filters,
        { page: page([row('middle', '2')]) },
        live,
        preserve,
      ),
    { initialProps: { live: false } },
  );
  await act(async () => {
    await result.current.request('head');
  });
  expect(result.current.waiting).toBe(0);
  rerender({ live: true });
  await act(async () => {});
  expect(result.current.items.map((x) => x.id)).toEqual(['middle']);
});
test('resuming a bounded backlog retains the not-yet-received count', async () => {
  get.mockResolvedValue(page([row('first', '3')], { count: 3 }));
  const { result, rerender } = renderHook(
    ({ live }) =>
      usePulseFeed(
        filters,
        { page: page([row('middle', '2')]) },
        live,
        preserve,
      ),
    { initialProps: { live: false } },
  );
  await act(async () => {
    await result.current.request('head');
  });
  expect(result.current.waiting).toBe(3);
  rerender({ live: true });
  await waitFor(() => expect(result.current.items).toHaveLength(2));
  expect(result.current.waiting).toBe(2);
});

test('a changed loaded group refreshes in place while held, without adding a waiting event', async () => {
  const group = row('day', '5', {
    kind: 'delegation_group',
    count: 14,
    amountAda: '200',
    drepCount: 9,
  });
  get.mockResolvedValue(
    page([], {
      count: 0,
      updatedGroups: [{ ...group, count: 15, amountAda: '210' }],
    }),
  );
  const { result } = renderHook(() =>
    usePulseFeed(filters, { page: page([group]) }, false, preserve),
  );
  await act(async () => {
    await result.current.request('head');
  });
  expect(result.current.items).toHaveLength(1);
  expect(result.current.items[0]).toMatchObject({
    count: 15,
    amountAda: '210',
  });
  expect(result.current.waiting).toBe(0);
  expect(preserve).toHaveBeenCalled();
});
