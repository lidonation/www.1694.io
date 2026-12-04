import axiosInstance from '../axiosInstance';
import { assertRequestedPeriod } from './analyticsPeriod';
import { CONFIGURED_NETWORK } from '@/constants/urls';
import { governanceActionsAnalyticsResponse } from '@/components/analytics/governanceActionsAnalytics.types';
import type { AnalyticsPeriod } from '@/components/analytics/analytics.types';

export async function getGovernanceActionsAnalytics(
  period: AnalyticsPeriod | null,
  signal?: AbortSignal,
) {
  const { data } = await axiosInstance.get('analytics/governance-actions', {
    params: period ?? undefined,
    signal,
  });
  const response = governanceActionsAnalyticsResponse.parse(data);
  if (response.network !== CONFIGURED_NETWORK)
    throw new Error('Analytics network does not match');
  assertRequestedPeriod(period, response, 'Governance actions');
  return response;
}
