'use client';
import { useSearchParams } from 'next/navigation';
import { getGovernanceActionsAnalytics } from '@/services/requests/getGovernanceActionsAnalytics';
import { useAnalyticsHistory } from '@/hooks/useAnalyticsHistory';
import { analyticsCalendar } from '@/lib/analyticsEpochs';
import { readAnalyticsAddress } from '@/lib/analyticsAddress';
import { CONFIGURED_NETWORK } from '@/constants/urls';
import { AnalyticsFrame } from './AnalyticsFrame';
import { useGovernanceActionsContent } from './GovernanceActionsContent';
import type { AnalyticsData } from './analytics.types';
import type { GovernanceActionsAnalyticsResponse } from './governanceActionsAnalytics.types';

export function GovernanceActionsAnalytics() {
  const search = useSearchParams().toString();
  const period = readAnalyticsAddress(
    '/analytics/governance-actions',
    new URLSearchParams(search),
    null,
  ).period;
  const history = useAnalyticsHistory(
    'governance-actions',
    period,
    getGovernanceActionsAnalytics,
  );
  return (
    <GovernanceActionsAnalyticsView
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
export function GovernanceActionsAnalyticsView({
  response,
  loading,
  error,
  refreshing,
  onRetry,
}: {
  response?: GovernanceActionsAnalyticsResponse;
  loading: boolean;
  error: boolean;
  refreshing: boolean;
  onRetry: () => void;
}) {
  const content = useGovernanceActionsContent(response, onRetry);
  let data: AnalyticsData = { status: loading ? 'loading' : 'error' };
  if (response) {
    const available = [response.actions, response.depositsLocked].filter(
      (p) => p.status !== 'unavailable',
    );
    const epochs = available.flatMap((p) =>
      p.source.latestEpoch === null || p.source.latestEpoch === undefined
        ? []
        : [p.source.latestEpoch],
    );
    const dates = available
      .flatMap((p) => (p.source.readAt ? [p.source.readAt] : []))
      .sort();
    data = {
      status: 'ready',
      currentEpoch: response.chainEpoch ?? response.period.to,
      metrics: {
        chainEpoch: response.chainEpoch,
        epoch: epochs.length ? Math.max(...epochs) : null,
        updatedAt: dates.at(-1) ?? null,
      },
      refreshingFailed: error,
      unavailableSources: [response.actions, response.depositsLocked]
        .filter((p) => p.status === 'unavailable')
        .map((p) => p.source.name),
    };
  }
  return (
    <AnalyticsFrame
      tabs={['treasury', 'dreps', 'governance-actions', 'voting-bodies']}
      calendar={analyticsCalendar[CONFIGURED_NETWORK]}
      data={data}
      refreshing={refreshing}
      onRetry={onRetry}
      content={content}
    />
  );
}
