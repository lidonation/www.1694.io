import axiosInstance from '../axiosInstance';
import { assertRequestedPeriod } from './analyticsPeriod';
import { delegationAnalyticsResponse } from '@/components/analytics/delegationAnalytics.types';
import type { AnalyticsPeriod } from '@/components/analytics/analytics.types';
export async function getDelegationAnalytics(
  period: AnalyticsPeriod | null,
  signal?: AbortSignal,
) {
  const { data } = await axiosInstance.get('analytics/delegation', {
    params: period ?? undefined,
    signal,
  });
  const response = delegationAnalyticsResponse.parse(data);
  assertRequestedPeriod(period, response, 'Delegation');
  return response;
}
