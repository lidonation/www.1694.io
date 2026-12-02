'use client';

import { CONFIGURED_NETWORK } from '@/constants/urls';
import { useGetMetricsQuery } from '@/hooks/useGetMetricsQuery';
import { analyticsCalendar } from '@/lib/analyticsEpochs';
import { AnalyticsFrame } from './AnalyticsFrame';
import type { AnalyticsData } from './analytics.types';

export function TreasuryAnalytics() {
  const {
    metrics,
    isMetricsError,
    isMetricsLoading,
    isMetricsFetching,
    refetchMetrics,
  } = useGetMetricsQuery();
  const currentEpoch = metrics?.chainEpoch;
  let data: AnalyticsData = { status: isMetricsLoading ? 'loading' : 'error' };
  if (metrics && typeof currentEpoch === 'number') {
    data = {
      status: 'ready',
      currentEpoch,
      metrics,
      refreshingFailed: isMetricsError,
    };
  }
  return (
    <AnalyticsFrame
      tabs={['treasury']}
      calendar={analyticsCalendar[CONFIGURED_NETWORK]}
      data={data}
      refreshing={isMetricsFetching}
      onRetry={() => void refetchMetrics()}
    />
  );
}
