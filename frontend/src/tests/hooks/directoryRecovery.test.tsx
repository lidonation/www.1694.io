import { afterEach, expect, test, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { useGetDRepsQuery } from '@/hooks/useGetDRepsQuery';
import { getDReps } from '@/services';
vi.mock('@/services', () => ({ getDReps: vi.fn() }));
const client = new QueryClient({
  defaultOptions: { queries: { retry: false } },
});
const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={client}>{children}</QueryClientProvider>
);
afterEach(() => {
  client.clear();
  vi.resetAllMocks();
});
const data = {
  data: [{ view: 'drep1known', given_name: 'Known server name' }],
  currentPage: 1,
  totalItems: 1,
  totalPages: 2,
};

test('hydration keeps server rows, failed refresh retains them, retry reuses the search and filters', async () => {
  vi.mocked(getDReps)
    .mockRejectedValueOnce(new Error('upstream failed'))
    .mockResolvedValue(data);
  const { result } = renderHook(
    () =>
      useGetDRepsQuery(
        'ada',
        1,
        'votes',
        'asc',
        'active',
        undefined,
        undefined,
        undefined,
        data,
      ),
    { wrapper },
  );
  expect(result.current.DReps).toEqual(data);
  expect(result.current.isDRepsLoading).toBe(false);
  await act(async () => {
    await result.current.refetchDReps();
  });
  await waitFor(() => expect(result.current.isError).toBe(true));
  expect(result.current.DReps).toEqual(data);
  await act(async () => {
    await result.current.refetchDReps();
  });
  await waitFor(() => expect(result.current.isError).toBe(false));
  expect(getDReps).toHaveBeenLastCalledWith(
    'ada',
    1,
    'votes',
    'asc',
    'active',
    undefined,
    undefined,
    undefined,
  );
});

test('a new query key has no previous page rows while the next response is pending', async () => {
  let finish: (value: unknown) => void = () => {};
  vi.mocked(getDReps).mockReturnValue(
    new Promise((resolve) => {
      finish = resolve;
    }),
  );
  const { result, rerender } = renderHook(
    ({ page }) =>
      useGetDRepsQuery(
        'ada',
        page,
        'votes',
        'asc',
        undefined,
        undefined,
        undefined,
        undefined,
        page === 1 ? data : undefined,
      ),
    { wrapper, initialProps: { page: 1 } },
  );
  expect(result.current.DReps).toEqual(data);
  rerender({ page: 2 });
  expect(result.current.isDRepsLoading).toBe(true);
  expect(result.current.DReps).toBeUndefined();
  await act(async () => {
    finish({ ...data, currentPage: 2 });
  });
  await waitFor(() => expect(result.current.DReps?.currentPage).toBe(2));
});
