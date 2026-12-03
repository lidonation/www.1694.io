import axiosInstance from '../axiosInstance';
import { drepAnalyticsResponse } from '@/components/analytics/drepAnalytics.types';
import type { AnalyticsPeriod } from '@/components/analytics/analytics.types';

export async function getDRepAnalytics(
  period: AnalyticsPeriod | null,
  signal?: AbortSignal,
) {
  const { data } = await axiosInstance.get('analytics/dreps', {
    params: period ?? undefined,
    signal,
  });
  const response = drepAnalyticsResponse.parse(data);
  if (
    period &&
    (response.period.from !== period.from ||
      response.period.to !== Math.min(period.to, response.chainEpoch))
  )
    throw new Error('DRep analytics period does not match the request');
  return response;
}
