'use client';

import { useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { getDRepAnalytics } from '@/services/requests/getDRepAnalytics';
import { useAnalyticsHistory } from '@/hooks/useAnalyticsHistory';
import { analyticsCalendar } from '@/lib/analyticsEpochs';
import { readAnalyticsAddress } from '@/lib/analyticsAddress';
import { CONFIGURED_NETWORK } from '@/constants/urls';
import {
  shippedAnalyticsTabs,
  type AnalyticsData,
  type AnalyticsPeriod,
} from './analytics.types';
import type {
  DRepAnalyticsResponse,
  DRepPopulationMode,
} from './drepAnalytics.types';
import {
  useDRepAnalyticsContent,
  useDRepTranslations,
} from './DRepAnalyticsContent';
import { DRepPopulation, DRepPopulationControl } from './DRepPopulation';
import { AnalyticsFrame } from './AnalyticsFrame';

export function DRepAnalytics() {
  const [mode, setMode] = useState<DRepPopulationMode>('active');
  const search = useSearchParams().toString();
  const address = readAnalyticsAddress(
    '/analytics/dreps',
    new URLSearchParams(search),
    null,
  );
  const period = address.period;
  const history = useAnalyticsHistory('dreps', period, getDRepAnalytics);
  return (
    <DRepAnalyticsView
      mode={mode}
      snapshot={<DRepPopulation mode={mode} showModeControl={false} />}
      scopeControl={<DRepPopulationControl mode={mode} onChange={setMode} />}
      response={history.data}
      period={period}
      loading={history.isLoading}
      error={history.isError}
      refreshing={history.isFetching}
      onRetry={() => {
        void history.refetch();
      }}
    />
  );
}

export function DRepAnalyticsView({
  mode = 'compare',
  snapshot,
  scopeControl,
  response,
  period,
  loading,
  error,
  refreshing,
  onRetry,
}: {
  mode?: DRepPopulationMode;
  snapshot?: React.ReactNode;
  scopeControl?: React.ReactNode;
  response?: DRepAnalyticsResponse;
  period: AnalyticsPeriod | null;
  loading: boolean;
  error: boolean;
  refreshing: boolean;
  onRetry: () => void;
}) {
  const content = useDRepAnalyticsContent(response, period, onRetry, mode);
  const t = useDRepTranslations();
  let data: AnalyticsData = { status: loading ? 'loading' : 'error' };
  if (response) {
    const sources = [
      response.votingPower,
      response.concentration,
      response.activeDReps,
      response.registeredDReps,
      response.delegatingAddresses,
      response.turnout,
    ].filter((series) => series.status !== 'unavailable');
    const epochs = sources.flatMap((series) =>
      typeof series.latestEpoch === 'number' ? [series.latestEpoch] : [],
    );
    const dates = sources
      .flatMap((series) => (series.updatedAt ? [series.updatedAt] : []))
      .sort();
    data = {
      status: 'ready',
      metrics: {
        chainEpoch: response.chainEpoch,
        epoch: epochs.length ? Math.max(...epochs) : null,
        updatedAt: dates.at(-1) ?? null,
      },
      currentEpoch: response.chainEpoch,
      refreshingFailed: error,
    };
  }
  return (
    <>
      <AnalyticsFrame
        tabs={shippedAnalyticsTabs}
        calendar={analyticsCalendar[CONFIGURED_NETWORK]}
        data={data}
        refreshing={refreshing}
        onRetry={onRetry}
        snapshot={
          <>
            {snapshot}
            {response && mode === 'compare' ? (
              <p className="type-caption text-text-secondary mt-space-4">
                {t('compareHistoryNote')}
              </p>
            ) : null}
          </>
        }
        scopeControl={scopeControl}
        content={content}
      />
      {mode !== 'registered' &&
      response?.turnout.points.some(
        (point) => point.denominator === 'current',
      ) ? (
        <p className="type-caption text-text-secondary pb-space-6">
          {t('currentDenominator')}
        </p>
      ) : null}
    </>
  );
}
