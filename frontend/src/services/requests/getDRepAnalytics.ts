import axiosInstance from '../axiosInstance';
import { assertRequestedPeriod } from './analyticsPeriod';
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
  assertRequestedPeriod(period, response, 'DRep');
  return response;
}
