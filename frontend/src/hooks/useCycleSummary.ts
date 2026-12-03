'use client';

import { useQuery } from '@tanstack/react-query';
import axiosInstance from '@/services/axiosInstance';
import { parseCycleSummary } from '@/services/cycleSummary.schema';

export function useCycleSummary(group?: string, cycle?: string) {
  return useQuery({
    queryKey: ['cycle-summary-cards', group, cycle],
    enabled: Boolean(group && cycle),
    queryFn: async ({ signal }) => {
      const response = await axiosInstance.get<unknown>(
        `/funding-groups/${encodeURIComponent(group!)}/cycles/${encodeURIComponent(cycle!)}/summary`,
        { signal },
      );
      const data = parseCycleSummary(response.data);
      if (data.group !== group || data.cycle !== cycle)
        throw new Error('Summary scope does not match the selected cycle');
      return data;
    },
    retry: false,
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });
}
