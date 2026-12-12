import axiosInstance from '../axiosInstance';
import type { TreasuryAnalytics } from '@/components/analytics/treasury.types';
import type { AnalyticsPeriod } from '@/components/analytics/analytics.types';

export async function getTreasuryAnalytics(
  period: AnalyticsPeriod | null,
  signal?: AbortSignal,
) {
  const response = await axiosInstance.get<TreasuryAnalytics>(
    'analytics/treasury',
    {
      params: period ?? undefined,
      signal,
    },
  );
  return response.data;
}
