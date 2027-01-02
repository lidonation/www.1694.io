'use client';

import {
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';
import axiosInstance from '@/services/axiosInstance';
import {
  assertCycleScope,
  parseCycleSummary,
  summaryPath,
} from '@/services/cycleSummary.schema';

/**
 * Shared read of a cycle's public summary response. The cards and the chart
 * region project the same response and mount together, so both fetch through
 * this query and concurrent reads collapse into one request. It is always
 * stale, so a projection's own refresh or retry still reaches the network;
 * the projections' own `staleTime` keeps list edits from re-reading.
 */
export const cycleSummaryResponseQuery = (group: string, cycle: string) => ({
  queryKey: ['cycle-summary-response', group, cycle] as const,
  queryFn: async ({ signal }: { signal: AbortSignal }) =>
    (
      await axiosInstance.get<unknown>(`/${summaryPath(group, cycle)}`, {
        signal,
      })
    ).data,
  retry: false,
  staleTime: 0,
});

export const cycleSummaryQuery = (
  client: QueryClient,
  group: string,
  cycle: string,
) => ({
  queryKey: ['cycle-summary-cards', group, cycle],
  queryFn: async () => {
    const data = parseCycleSummary(
      await client.fetchQuery(cycleSummaryResponseQuery(group, cycle)),
    );
    return assertCycleScope(data, group, cycle);
  },
});

export function useCycleSummary(
  group?: string,
  cycle?: string,
  retryOnMount = true,
) {
  const client = useQueryClient();
  return useQuery({
    ...cycleSummaryQuery(client, group!, cycle!),
    enabled: Boolean(group && cycle),
    retry: false,
    retryOnMount,
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });
}
