import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { expect, test, vi } from 'vitest';
import type { ReactNode } from 'react';
import { useGetDRepDelegatorsQuery } from '@/hooks/useGetDRepDelegators';
import { getDRepDelegators } from '@/services/requests/getDRepDelegatorsList';

vi.mock('@/lib', () => ({
  convertDrepPhraseToCIP105: (id: string) => `canonical-${id}`,
}));
vi.mock('@/services/requests/getDRepDelegatorsList', () => ({
  getDRepDelegators: vi.fn(),
}));
const request = vi.mocked(getDRepDelegators);
const response = {
  currentEpoch: 594,
  data: [],
  totalItems: 0,
  totalPages: 0,
  currentPage: 3,
  itemsPerPage: 24,
};

test('surfaces rejected reads, retries the same state and caches different page sizes independently', async () => {
  request
    .mockReset()
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValue(response);
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const view = renderHook(
    ({ size }) =>
      useGetDRepDelegatorsQuery('drep1test', 3, size, 'epoch', 'asc'),
    { wrapper, initialProps: { size: 24 } },
  );
  await waitFor(() => expect(view.result.current.isDelegatorsError).toBe(true));
  expect(view.result.current.Delegators).toBeUndefined();
  expect(request).toHaveBeenCalledWith(
    'canonical-drep1test',
    3,
    24,
    'epoch',
    'asc',
  );
  await act(async () => {
    await view.result.current.refetchDelegators();
  });
  await waitFor(() => expect(view.result.current.Delegators).toEqual(response));
  expect(view.result.current.isDelegatorsError).toBe(false);
  view.rerender({ size: 12 });
  await waitFor(() =>
    expect(request).toHaveBeenLastCalledWith(
      'canonical-drep1test',
      3,
      12,
      'epoch',
      'asc',
    ),
  );
  expect(client.getQueryCache().getAll()).toHaveLength(2);
  view.unmount();
  client.clear();
});
