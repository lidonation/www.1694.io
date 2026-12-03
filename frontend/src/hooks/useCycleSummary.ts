'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import axiosInstance from '@/services/axiosInstance';
import { parseCycleSummary, summaryPath } from '@/services/cycleSummary.schema';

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

export function useCycleSummary(group?: string, cycle?: string) {
  const client = useQueryClient();
  return useQuery({
    queryKey: ['cycle-summary-cards', group, cycle],
    enabled: Boolean(group && cycle),
    queryFn: async () => {
      const data = parseCycleSummary(
        await client.fetchQuery(cycleSummaryResponseQuery(group!, cycle!)),
      );
      if (data.group !== group || data.cycle !== cycle)
        throw new Error('Summary scope does not match the selected cycle');
      return data;
    },
    retry: false,
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });
}
