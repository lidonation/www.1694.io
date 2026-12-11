import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { expect, it, vi } from 'vitest';
import { useGetMetricsQuery } from '@/hooks/useGetMetricsQuery';

const { get } = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock('@/services/axiosInstance', () => ({ default: { get } }));

it('isolates Home, directory and default metrics while sharing directory figures with the table', async () => {
  const activeByScope: Record<string, number> = { directory: 4, home: 6 };
  get.mockImplementation(
    (_url: string, options?: { params: URLSearchParams }) =>
      Promise.resolve({
        data: {
          totalRegisteredDReps: 10,
          totalActiveDReps:
            activeByScope[options?.params.get('scope') ?? ''] ?? 8,
          totalLiveStake: 10,
          totalVotingPower: 7,
          totalRegisteredStakeAddresses: 22,
        },
      }),
  );
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const { result, unmount } = renderHook(
    () => ({
      general: useGetMetricsQuery(),
      home: useGetMetricsQuery('home'),
      figures: useGetMetricsQuery('directory'),
      table: useGetMetricsQuery('directory'),
    }),
    { wrapper },
  );
  await waitFor(() => {
    expect(result.current.general.metrics?.totalActiveDReps).toBe(8);
    expect(result.current.home.metrics?.totalActiveDReps).toBe(6);
    expect(result.current.figures.metrics?.totalActiveDReps).toBe(4);
    expect(result.current.table.metrics?.totalActiveDReps).toBe(4);
  });
  expect(get).toHaveBeenCalledTimes(3);
  expect(get).toHaveBeenCalledWith('misc/metrics', {
    params: new URLSearchParams('scope=home'),
  });
  expect(get).toHaveBeenCalledWith('misc/metrics');
  expect(get).toHaveBeenCalledWith('misc/metrics', {
    params: new URLSearchParams('scope=directory'),
  });
  unmount();
  client.clear();
});
