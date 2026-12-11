'use client';
import { useSearchParams } from 'next/navigation';
import { getDelegationAnalytics } from '@/services/requests/getDelegationAnalytics';
import { useAnalyticsHistory } from '@/hooks/useAnalyticsHistory';
import { analyticsCalendar } from '@/lib/analyticsEpochs';
import { readAnalyticsAddress } from '@/lib/analyticsAddress';
import { CONFIGURED_NETWORK } from '@/constants/urls';
import { AnalyticsFrame } from './AnalyticsFrame';
import { useDelegationContent } from './DelegationContent';
import { shippedAnalyticsTabs, type AnalyticsData } from './analytics.types';
import type { DelegationAnalyticsResponse } from './delegationAnalytics.types';

export function DelegationAnalytics() {
  const search = useSearchParams().toString();
  const period = readAnalyticsAddress(
    '/analytics/delegation',
    new URLSearchParams(search),
    null,
  ).period;
  const history = useAnalyticsHistory(
    'delegation',
    period,
    getDelegationAnalytics,
  );
  return (
    <DelegationAnalyticsView
      response={history.data}
      loading={history.isLoading}
      error={history.isError}
      refreshing={history.isFetching}
      onRetry={() => {
        void history.refetch();
      }}
    />
  );
}
export function DelegationAnalyticsView({
  response,
  loading,
  error,
  refreshing,
  onRetry,
}: {
  response?: DelegationAnalyticsResponse;
  loading: boolean;
  error: boolean;
  refreshing: boolean;
  onRetry: () => void;
}) {
  const content = useDelegationContent(response, onRetry);
  let data: AnalyticsData = { status: loading ? 'loading' : 'error' };
  if (response) {
    const sources = [
      response.stakedAda,
      response.changes,
      response.delegators,
      response.sizes,
    ].filter((s) => s.status !== 'unavailable');
    const epochs = sources.flatMap((s) =>
      s.latestEpoch === null ? [] : [s.latestEpoch],
    );
    const dates = sources
      .flatMap((s) => (s.updatedAt ? [s.updatedAt] : []))
      .sort();
    data = {
      status: 'ready',
      currentEpoch: response.chainEpoch,
      metrics: {
        chainEpoch: response.chainEpoch,
        epoch: epochs.length ? Math.max(...epochs) : null,
        updatedAt: dates.at(-1) ?? null,
      },
      refreshingFailed: error,
    };
  }
  return (
    <AnalyticsFrame
      tabs={shippedAnalyticsTabs}
      calendar={analyticsCalendar[CONFIGURED_NETWORK]}
      data={data}
      refreshing={refreshing}
      onRetry={onRetry}
      content={content}
    />
  );
}
