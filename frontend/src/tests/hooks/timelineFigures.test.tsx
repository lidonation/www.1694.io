import React from 'react';
import { afterEach, expect, test, vi, beforeEach } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useGetDRepTimelineQuery } from '@/hooks/useGetDRepTimelineQuery';
import { useGetDRepTimelineFiguresQuery } from '@/hooks/useGetDRepTimelineFiguresQuery';
import { getDRepTimeline } from '@/services/requests/getDRepTimeline';
import { getDRepTimelineFigures } from '@/services/requests/getDRepTimelineFigures';
vi.mock('@/context/authContext', () => ({
  useAuth: () => ({ isAuthenticated: false }),
}));
vi.mock('@/lib', () => ({ convertDrepPhraseToCIP105: (id: string) => id }));
vi.mock('@/services/requests/getDRepTimeline', () => ({
  getDRepTimeline: vi.fn(),
}));

/** The site source answers empty; each test scripts the chain source. */
const emptySource = { epochs: [], nextCursor: null, prevCursor: null };
const chain = vi.fn<typeof getDRepTimeline>();
beforeEach(() => {
  vi.mocked(getDRepTimeline).mockImplementation((id, options) =>
    options?.sources === 'site'
      ? Promise.resolve(emptySource)
      : chain(id, options),
  );
});
vi.mock('@/services/requests/getDRepTimelineFigures', () => ({
  getDRepTimelineFigures: vi.fn(),
}));
let client: QueryClient;
afterEach(() => {
  client?.clear();
  vi.resetAllMocks();
});
const page = {
  epochs: [{ epochNo: 609, items: [{ id: 'public' }] }],
  nextCursor: '608',
  prevCursor: null,
  figuresRevision: '1',
};
const figures = {
  summary: {
    delegationChanges: {
      joined: 1,
      left: 0,
      netLovelace: '1000000',
      fromEpoch: 604,
      toEpoch: 609,
    },
  },
  network: 'preview',
  canonicalDrepId: 'id:drep',
  epoch: 609,
  sourceRevision: '1',
  sourceUpdatedAt: '2026-11-01T00:00:00Z',
  coverage: 'unknown' as const,
};
function wrapper({ children }: { children: React.ReactNode }) {
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
test('starts in parallel; a held figures promise cannot delay list/paging/filter changes', async () => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  chain.mockResolvedValue(page);
  const held = Promise.withResolvers<typeof figures>();
  vi.mocked(getDRepTimelineFigures).mockReturnValue(held.promise);
  const { result, rerender } = renderHook(
    ({ filter }: { filter: string[] }) => {
      const list = useGetDRepTimelineQuery('drep', filter);
      const stats = useGetDRepTimelineFiguresQuery(
        'drep',
        list.figuresSource?.figuresRevision,
      );
      return { list, stats };
    },
    { initialProps: { filter: ['va'] }, wrapper },
  );
  await waitFor(() => expect(result.current.list.epochs).toHaveLength(1));
  expect(getDRepTimelineFigures).toHaveBeenCalledTimes(1);
  expect(result.current.stats.isPending).toBe(true);
  act(() => result.current.list.setCursor('608'));
  await waitFor(() => expect(chain).toHaveBeenCalledTimes(2));
  rerender({ filter: ['n'] });
  await waitFor(() => expect(chain).toHaveBeenCalledTimes(3));
  expect(getDRepTimelineFigures).toHaveBeenCalledTimes(1);
  await act(async () => held.resolve(figures));
  await waitFor(() => expect(result.current.stats.data).toEqual(figures));
});
test('failure/retry affects figures only, and a newer list revision invalidates once', async () => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  chain.mockResolvedValue(page);
  vi.mocked(getDRepTimelineFigures)
    .mockRejectedValueOnce(Error('offline'))
    .mockResolvedValueOnce(figures)
    .mockResolvedValueOnce({ ...figures, sourceRevision: '2' });
  const { result, rerender } = renderHook(
    ({ revision }) => {
      const list = useGetDRepTimelineQuery('drep');
      const stats = useGetDRepTimelineFiguresQuery('drep', revision);
      return { list, stats };
    },
    { initialProps: { revision: '1' }, wrapper },
  );
  await waitFor(() => expect(result.current.stats.isError).toBe(true));
  await act(async () => {
    await result.current.stats.refetch();
  });
  expect(chain).toHaveBeenCalledTimes(1);
  await waitFor(() =>
    expect(result.current.stats.data?.sourceUpdatedAt).toBe(
      figures.sourceUpdatedAt,
    ),
  );
  rerender({ revision: '2' });
  await waitFor(() =>
    expect(result.current.stats.data?.sourceRevision).toBe('2'),
  );
  expect(getDRepTimelineFigures).toHaveBeenCalledTimes(3);
  rerender({ revision: '1' });
  expect(getDRepTimelineFigures).toHaveBeenCalledTimes(3);
});

test('a changed revision generation refetches once even if its counter restarted', async () => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const old = 'a'.repeat(32) + ':20',
    fresh = 'b'.repeat(32) + ':0';
  vi.mocked(getDRepTimelineFigures)
    .mockResolvedValueOnce({ ...figures, sourceRevision: old })
    .mockResolvedValueOnce({ ...figures, sourceRevision: fresh });
  const { result, rerender } = renderHook(
    ({ revision }) => useGetDRepTimelineFiguresQuery('drep', revision),
    { initialProps: { revision: old }, wrapper },
  );
  await waitFor(() => expect(result.current.data?.sourceRevision).toBe(old));
  rerender({ revision: fresh });
  await waitFor(() => expect(result.current.data?.sourceRevision).toBe(fresh));
  expect(getDRepTimelineFigures).toHaveBeenCalledTimes(2);
});

test('an epoch boundary refreshes the six-epoch figures even without a source mutation', async () => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  vi.mocked(getDRepTimelineFigures)
    .mockResolvedValueOnce(figures)
    .mockResolvedValueOnce({ ...figures, epoch: 610 });
  const { result, rerender } = renderHook(
    ({ epoch }) => useGetDRepTimelineFiguresQuery('drep', '1', epoch),
    { initialProps: { epoch: 609 }, wrapper },
  );
  await waitFor(() => expect(result.current.data?.epoch).toBe(609));
  rerender({ epoch: 610 });
  await waitFor(() => expect(result.current.data?.epoch).toBe(610));
  expect(getDRepTimelineFigures).toHaveBeenCalledTimes(2);
});

test('an unavailable source marker revalidates a retained public value instead of silently presenting it as current', async () => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  vi.mocked(getDRepTimelineFigures)
    .mockResolvedValueOnce(figures)
    .mockRejectedValueOnce(Error('source unavailable'));
  const { result, rerender } = renderHook(
    ({ revision }: { revision: string | null }) =>
      useGetDRepTimelineFiguresQuery('drep', revision),
    { initialProps: { revision: '1' }, wrapper },
  );
  await waitFor(() => expect(result.current.data).toEqual(figures));
  rerender({ revision: null });
  await waitFor(() => expect(result.current.isError).toBe(true));
  expect(getDRepTimelineFigures).toHaveBeenCalledTimes(2);
});

test('a source change observed while paging refreshes figures, including a generation rollback', async () => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const old = 'a'.repeat(32) + ':20';
  const fresh = 'b'.repeat(32) + ':0';
  chain
    .mockResolvedValueOnce({ ...page, figuresRevision: old, chainEpoch: 609 })
    .mockResolvedValueOnce({
      ...page,
      nextCursor: '607',
      figuresRevision: fresh,
      chainEpoch: 610,
    });
  vi.mocked(getDRepTimelineFigures)
    .mockResolvedValueOnce({ ...figures, sourceRevision: old })
    .mockResolvedValueOnce({ ...figures, sourceRevision: fresh, epoch: 610 });
  const { result } = renderHook(
    () => {
      const list = useGetDRepTimelineQuery('drep');
      const source = list.figuresSource;
      const stats = useGetDRepTimelineFiguresQuery(
        'drep',
        source?.figuresRevision,
        source?.chainEpoch,
      );
      return { list, stats };
    },
    { wrapper },
  );
  await waitFor(() =>
    expect(result.current.stats.data?.sourceRevision).toBe(old),
  );
  act(() => result.current.list.setCursor('608'));
  await waitFor(() => expect(chain).toHaveBeenCalledTimes(2));
  await waitFor(() =>
    expect(result.current.stats.data?.sourceRevision).toBe(fresh),
  );
  expect(getDRepTimelineFigures).toHaveBeenCalledTimes(2);
  expect(result.current.list.firstPage?.figuresRevision).toBe(old);
});
