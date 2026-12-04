import axiosInstance from '../axiosInstance';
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
  if (
    period &&
    (response.period.from !== period.from ||
      response.period.to !== Math.min(period.to, response.chainEpoch))
  )
    throw new Error(
      'Voting bodies analytics period does not match the request',
    );
  return response;
}
