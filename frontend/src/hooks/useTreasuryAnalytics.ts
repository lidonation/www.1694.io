'use client';
import { isAxiosError } from 'axios';
import { useQuery } from '@tanstack/react-query';
import { CONFIGURED_NETWORK } from '@/constants/urls';
import { getTreasuryAnalytics } from '@/services/requests/getTreasuryAnalytics';
import type { AnalyticsPeriod } from '@/components/analytics/analytics.types';

export function useTreasuryAnalytics(period: AnalyticsPeriod | null) {
  return useQuery({
    queryKey: [
      'analytics',
      'treasury',
      CONFIGURED_NETWORK,
      period?.from,
      period?.to,
    ],
    queryFn: async ({ signal }) => {
      try {
        return await getTreasuryAnalytics(period, signal);
      } catch (error) {
        // A held horizon can be behind a syntactically valid URL period.
        // Read the default horizon so the frame can canonicalize that URL.
        if (period && isAxiosError(error) && error.response?.status === 400)
          return getTreasuryAnalytics(null, signal);
        throw error;
      }
    },
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });
}
