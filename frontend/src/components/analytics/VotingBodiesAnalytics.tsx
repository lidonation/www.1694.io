'use client';
import { useSearchParams } from 'next/navigation';
import { getVotingBodiesAnalytics } from '@/services/requests/getVotingBodiesAnalytics';
import { useAnalyticsHistory } from '@/hooks/useAnalyticsHistory';
import { analyticsCalendar } from '@/lib/analyticsEpochs';
import { readAnalyticsAddress } from '@/lib/analyticsAddress';
import { CONFIGURED_NETWORK } from '@/constants/urls';
import { AnalyticsFrame } from './AnalyticsFrame';
import { useVotingBodiesContent } from './VotingBodiesContent';
import type { AnalyticsData } from './analytics.types';
import type { VotingBodiesAnalyticsResponse } from './votingBodiesAnalytics.types';

export function VotingBodiesAnalytics() {
  const search = useSearchParams().toString();
  const period = readAnalyticsAddress(
    '/analytics/voting-bodies',
    new URLSearchParams(search),
    null,
  ).period;
  const history = useAnalyticsHistory(
    'voting-bodies',
    period,
    getVotingBodiesAnalytics,
  );
  return (
    <VotingBodiesAnalyticsView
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
export function VotingBodiesAnalyticsView({
  response,
  loading,
  error,
  refreshing,
  onRetry,
}: {
  response?: VotingBodiesAnalyticsResponse;
  loading: boolean;
  error: boolean;
  refreshing: boolean;
  onRetry: () => void;
}) {
  const content = useVotingBodiesContent(response, onRetry);
  let data: AnalyticsData = { status: loading ? 'loading' : 'error' };
  if (response) {
    const sources = [
      response.votesByType,
      response.turnout,
      response.committee,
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
      tabs={['treasury', 'dreps', 'governance-actions', 'voting-bodies']}
      calendar={analyticsCalendar[CONFIGURED_NETWORK]}
      data={data}
      refreshing={refreshing}
      onRetry={onRetry}
      content={content}
    />
  );
}
