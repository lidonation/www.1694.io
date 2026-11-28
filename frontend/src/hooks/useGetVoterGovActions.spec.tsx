import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { getVoterGovActions } from '@/services/requests/getVoterGovActions';
import { useGetVoterGovActionsQuery } from './useGetVoterGovActions';
vi.mock('@/services/requests/getVoterGovActions', () => ({
  getVoterGovActions: vi.fn(),
}));
describe('impact query cache', () => {
  it('separates DRep filters and forwards cancellation without changing the address', async () => {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false, staleTime: Infinity } },
    });
    vi.mocked(getVoterGovActions).mockImplementation(
      async (_address, _page, drep) => ({ data: [], filter: drep }) as never,
    );
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
    const { result, rerender, unmount } = renderHook(
      ({ drep }) => useGetVoterGovActionsQuery('stake1', 1, drep, 5),
      { wrapper, initialProps: { drep: 'A' } },
    );
    await waitFor(() =>
      expect(result.current.isVoterGovActionsLoading).toBe(false),
    );
    rerender({ drep: 'B' });
    await waitFor(() =>
      expect(getVoterGovActions).toHaveBeenLastCalledWith(
        'stake1',
        1,
        'B',
        5,
        expect.any(AbortSignal),
      ),
    );
    expect(client.getQueryCache().getAll()).toHaveLength(2);
    unmount();
    client.clear();
  });
});
