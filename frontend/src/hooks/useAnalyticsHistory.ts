'use client';
import { isAxiosError } from 'axios';
import { useQuery } from '@tanstack/react-query';
import { CONFIGURED_NETWORK } from '@/constants/urls';
import type {
  AnalyticsPeriod,
  AnalyticsTab,
} from '@/components/analytics/analytics.types';

/** One cached history read per analytics tab, network and period. */
export function useAnalyticsHistory<T>(
  tab: AnalyticsTab,
  period: AnalyticsPeriod | null,
  read: (period: AnalyticsPeriod | null, signal?: AbortSignal) => Promise<T>,
) {
  return useQuery({
    queryKey: ['analytics', tab, CONFIGURED_NETWORK, period?.from, period?.to],
    queryFn: async ({ signal }) => {
      try {
        return await read(period, signal);
      } catch (error) {
        // A held horizon can be behind a syntactically valid URL period.
        // Read the default horizon so the frame can canonicalize that URL.
        if (period && isAxiosError(error) && error.response?.status === 400)
          return read(null, signal);
        throw error;
      }
    },
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });
}
