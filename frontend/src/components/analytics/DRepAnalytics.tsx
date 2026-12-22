'use client';

import { useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useRememberedView } from '@/hooks/useSettings';
import { drepPopulationSetting } from '@/lib/settings/definitions';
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
import {
  DRepPopulation,
  DRepPopulationControl,
  useDRepPopulationSnapshot,
} from './DRepPopulation';
import type { DRepPopulationSnapshot } from '@/services/requests/getDRepPopulation';
import { AnalyticsFrame } from './AnalyticsFrame';

export function DRepAnalytics() {
  const [mode, setMode] = useRememberedView(drepPopulationSetting);
  const search = useSearchParams().toString();
  const address = readAnalyticsAddress(
    '/analytics/dreps',
    new URLSearchParams(search),
    null,
  );
  const period = address.period;
  const history = useAnalyticsHistory('dreps', period, getDRepAnalytics);
  const population = useDRepPopulationSnapshot();
  return (
    <DRepAnalyticsView
      mode={mode}
      cohortSnapshot={
        population.data?.kind === 'complete' ? population.data.data : undefined
      }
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
  cohortSnapshot,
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
  cohortSnapshot?: DRepPopulationSnapshot;
  snapshot?: React.ReactNode;
  scopeControl?: React.ReactNode;
  response?: DRepAnalyticsResponse;
  period: AnalyticsPeriod | null;
  loading: boolean;
  error: boolean;
  refreshing: boolean;
  onRetry: () => void;
}) {
  const content = useDRepAnalyticsContent(
    response,
    period,
    onRetry,
    mode,
    cohortSnapshot,
  );
  const t = useDRepTranslations();
  let data: AnalyticsData = { status: loading ? 'loading' : 'error' };
  if (response) {
    const sources = [
      mode === 'registered' ? response.registeredStake : response.votingPower,
      ...(mode === 'retired'
        ? []
        : [response.activeDReps, response.registeredDReps]),
      ...(mode === 'active' || mode === 'compare'
        ? [response.concentration, response.turnout]
        : []),
      ...(mode === 'registered' ? [response.registeredTurnout] : []),
      ...(mode === 'compare' ? [response.delegatingAddresses] : []),
    ]
      .filter((series) => series !== undefined)
      .filter((series) => series.status !== 'unavailable');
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
            {response ? (
              <p className="type-caption text-text-secondary mt-space-4">
                {mode === 'compare'
                  ? t('historyScopeNote')
                  : t(`cohort.${mode}Note`)}
              </p>
            ) : null}
          </>
        }
        scopeControl={scopeControl}
        content={content}
      />
      {(mode === 'active' || mode === 'compare') &&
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
