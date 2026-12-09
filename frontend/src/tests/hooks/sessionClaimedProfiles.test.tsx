import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import { useState, type ReactNode } from 'react';
import { expect, test, vi } from 'vitest';
import { useGetVoterClaimedProfilesQuery } from '@/hooks/useGetVoterClaimedProfilesQuery';

const get = vi.hoisted(() => vi.fn());
vi.mock('@/services/axiosInstance', () => ({ default: { get } }));

function wrapper({ children }: { children: ReactNode }) {
  const [client] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: false } } }),
  );
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

test('loads claimed profiles using the authenticated session even without a DRep ID', async () => {
  get.mockResolvedValue({ data: [{ claimedDRepBech32: 'drep-one' }] });
  const { result } = renderHook(
    () => useGetVoterClaimedProfilesQuery(undefined, 'stake-one'),
    { wrapper },
  );
  await waitFor(() => expect(result.current.claimedProfiles).toHaveLength(1));
  expect(get).toHaveBeenCalledWith('/dreps/my-claimed-profiles');
});

test('does not fall back to public claims when the session lookup fails', async () => {
  get.mockReset();
  get.mockRejectedValue(new Error('offline'));
  const { result } = renderHook(
    () => useGetVoterClaimedProfilesQuery('drep-one', 'stake-one'),
    { wrapper },
  );
  await waitFor(() => expect(result.current.fetchError).toBeTruthy());
  expect(get).toHaveBeenCalledTimes(1);
  expect(get).toHaveBeenCalledWith('/dreps/my-claimed-profiles');
});
