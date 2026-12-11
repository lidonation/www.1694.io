import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { useGetDRepMetadataQuery } from '@/hooks/useGetDRepMetadataQuery';
import { getDRepMetadata } from '@/services/requests/getDRepMetadata';
vi.mock('@/services/requests/getDRepMetadata', () => ({
  getDRepMetadata: vi.fn(),
}));
vi.mock('@/lib', () => ({ convertDrepPhraseToCIP105: (id: string) => id }));
afterEach(() => localStorage.removeItem('isUpdating'));
test('retains transport error and exposes a metadata-only retry', async () => {
  localStorage.setItem('isUpdating', 'true');
  const error = { response: { status: 503 } };
  vi.mocked(getDRepMetadata).mockRejectedValue(error);
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const { result } = renderHook(() => useGetDRepMetadataQuery('drep1test'), {
    wrapper: ({ children }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
  await waitFor(() => expect(result.current.metadataError).toEqual(error), {
    timeout: 6000,
  });
  expect(result.current.refetchMetadata).toEqual(expect.any(Function));
  vi.mocked(getDRepMetadata).mockResolvedValue({ body: { givenName: 'Ada' } });
  await result.current.refetchMetadata();
  await waitFor(() =>
    expect(result.current.metadata).toEqual({ body: { givenName: 'Ada' } }),
  );
  client.clear();
});
