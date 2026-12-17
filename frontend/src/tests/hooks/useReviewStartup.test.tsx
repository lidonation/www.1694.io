import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { expect, test, vi } from 'vitest';
import { useReviewCounts } from '@/components/review/useReview';

const service = vi.hoisted(() => ({
  loaded: vi.fn(),
  counts: vi.fn(),
}));
vi.mock('@/context/authContext', () => ({
  useAuth: () => ({
    isAuthenticated: false,
    isAuthenticating: false,
    sessionChange: null,
  }),
}));
vi.mock('@/services/requests/reviewer', () => {
  service.loaded();
  return {
    getReviewCounts: service.counts,
    reviewNotFound: (error: unknown) => error === 'not-found',
  };
});

test('anonymous startup does not initialize reviewer code; enabled reads keep errors private', async () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const { result, rerender, unmount } = renderHook(
    ({ enabled }) => useReviewCounts(enabled),
    { initialProps: { enabled: false }, wrapper },
  );
  await act(async () => {});
  expect(service.loaded).not.toHaveBeenCalled();
  expect(service.counts).not.toHaveBeenCalled();

  service.counts.mockRejectedValueOnce('not-found');
  rerender({ enabled: true });
  await waitFor(() => expect(result.current.isSuccess).toBe(true));
  expect(result.current.data).toBeNull();
  expect(service.loaded).toHaveBeenCalledTimes(1);
  expect(service.counts).toHaveBeenCalledWith(expect.any(AbortSignal));

  const counts = { total: 3 };
  service.counts.mockResolvedValueOnce(counts);
  await act(async () => {
    await result.current.refetch();
  });
  await waitFor(() => expect(result.current.data).toEqual(counts));
  unmount();
  client.clear();
});
