import axiosInstance from '../axiosInstance';
import { assertRequestedPeriod } from './analyticsPeriod';
import { votingBodiesAnalyticsResponse } from '@/components/analytics/votingBodiesAnalytics.types';
import type { AnalyticsPeriod } from '@/components/analytics/analytics.types';

export async function getVotingBodiesAnalytics(
  period: AnalyticsPeriod | null,
  signal?: AbortSignal,
) {
  const { data } = await axiosInstance.get('analytics/voting-bodies', {
    params: period ?? undefined,
    signal,
  });
  const response = votingBodiesAnalyticsResponse.parse(data);
  assertRequestedPeriod(period, response, 'Voting bodies');
  return response;
}
