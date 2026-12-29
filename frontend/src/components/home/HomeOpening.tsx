'use client';

import type { ReactNode } from 'react';
import { useFormatter, useTranslations, useNow } from 'next-intl';
import { GlobalSearch } from '@/components/search/GlobalSearch';
import { headerDestinations as routes } from '@/components/layout/header.types';
import { useGetMetricsQuery } from '@/hooks/useGetMetricsQuery';
import { isMetricsStale } from '@/lib/metricsFreshness';
import type { Metrics } from '../../../types/commonTypes';
import { Button } from '@/components/ui/Button';
import { Link } from '@/components/ui/Link';
import { Alert } from '@/components/ui/Alert';
import { LiveIndicator } from '@/components/ui/LiveIndicator';
import {
  ActiveDRepsFigure,
  VotingPowerFigure,
  MetricRow,
  MetricsSource,
  formatCount,
  shortAda,
} from '@/components/metrics/GovernanceFigures';

function RefetchButton({
  label,
  fetching,
  onRefetch,
}: {
  label: string;
  fetching: boolean;
  onRefetch?: () => unknown;
}) {
  return (
    <Button
      variant="secondary"
      disabled={fetching}
      onClick={() => void onRefetch?.()}
    >
      {label}
    </Button>
  );
}

function OutlookPanel({
  data,
  loading,
  error,
  fetching = false,
  onRefetch,
  pending = false,
}: {
  data?: Metrics;
  loading: boolean;
  error: boolean;
  fetching?: boolean;
  onRefetch?: () => unknown;
  /** Streaming placeholder: same shape, distinct ids, no live-panel hooks. */
  pending?: boolean;
}) {
  const format = useFormatter();
  const t = useTranslations('homeOpening');
  const now = useNow({ updateInterval: 60000 }).getTime();
  // Retained figures after a failed refresh are stale; otherwise use provenance.
  const stale = !loading && (error ? !!data : isMetricsStale(data, now));
  const live = !stale && !loading && !error && (data?.liveProposals ?? 0) > 0;
  const headingId = pending
    ? 'governance-outlook-pending'
    : 'governance-outlook';
  return (
    <section
      aria-labelledby={headingId}
      data-home-panel-loading={pending ? 'metrics' : undefined}
      className="bg-surface-raised border-border-subtle rounded-large p-space-5 min-w-0 border"
    >
      <h2 id={headingId} className="type-title-sm text-text-primary mb-space-4">
        {t('outlook')}
      </h2>
      {loading ? (
        <p
          role="status"
          className="type-body-small text-text-secondary mb-space-3"
        >
          {t('loading')}
        </p>
      ) : null}
      <div
        aria-busy={loading}
        className="divide-border-subtle [&>div]:py-space-4 flex flex-col divide-y [&>div:first-child]:pt-0"
      >
        <ActiveDRepsFigure metrics={data} loading={loading} />
        <VotingPowerFigure metrics={data} loading={loading} />
        <div>
          <dl>
            <MetricRow label={t('actions')} loading={loading}>
              <LiveIndicator active={live}>
                {formatCount(data?.liveProposals, format)}
              </LiveIndicator>{' '}
              <span>/ {formatCount(data?.totalProposals, format)}</span>
            </MetricRow>
          </dl>
        </div>
        <div>
          <dl>
            <MetricRow label={t('treasury')} loading={loading}>
              {shortAda(data?.treasury?.withdrawn)} /{' '}
              {shortAda(data?.treasury?.balance)}
            </MetricRow>
          </dl>
          {typeof data?.treasury?.epoch === 'number' &&
          data.treasury.epoch !== data.epoch ? (
            <p className="type-caption text-text-secondary mt-space-1">
              {t('treasuryEpoch', { epoch: data.treasury.epoch })}
            </p>
          ) : null}
        </div>
      </div>
      {error ? (
        <div className="my-space-3 gap-space-3 flex flex-col items-start">
          <Alert kind="danger" title={t('error')}>
            {t('errorDescription')}
          </Alert>
          <RefetchButton
            label={t('tryAgain')}
            fetching={fetching}
            onRefetch={onRefetch}
          />
        </div>
      ) : null}
      <div className="mt-space-4 gap-space-2 flex flex-col items-start">
        <MetricsSource
          metrics={data}
          loading={loading}
          stale={stale}
          now={now}
        />
        {stale ? (
          <p className="type-body-small text-text-secondary">
            {t('staleDescription')}
          </p>
        ) : null}
        <div className="mt-space-3 gap-space-3 flex flex-wrap items-center">
          {stale && !error ? (
            <RefetchButton
              label={t('checkAgain')}
              fetching={fetching}
              onRefetch={onRefetch}
            />
          ) : null}
          <Button variant="secondary" href={routes.analytics}>
            {t('analytics')}
          </Button>
        </div>
      </div>
    </section>
  );
}

export function GovernanceOutlook({
  initialUnavailable = false,
}: {
  initialUnavailable?: boolean;
}) {
  const {
    metrics,
    isMetricsLoading: queryLoading,
    isMetricsError: queryError,
    isMetricsFetching,
    refetchMetrics,
  } = useGetMetricsQuery('home');
  // A server failure stays an error until a real client response arrives.
  const error = queryError || (initialUnavailable && !metrics);
  return (
    <OutlookPanel
      data={metrics}
      loading={queryLoading && !error}
      error={error}
      fetching={isMetricsFetching}
      onRefetch={refetchMetrics}
    />
  );
}

/**
 * The outlook's own loading shape while its server seed streams. It touches no
 * query: a cache entry created here would make the streamed HydrationBoundary
 * defer its seed to an effect, so server HTML would lose the figures.
 */
export function GovernanceOutlookPlaceholder() {
  return <OutlookPanel loading error={false} pending />;
}

export function HomeOpening({ outlook }: { outlook: ReactNode }) {
  const t = useTranslations('homeOpening');
  return (
    <div className="home-opening gap-space-6 grid min-w-0 lg:grid-cols-12">
      <section aria-labelledby="home-title" className="min-w-0 lg:col-span-7">
        <h1
          id="home-title"
          className="type-title-2xl text-text-primary max-w-[676px] wrap-anywhere"
        >
          {t('title')}
        </h1>
        <p className="type-body-large text-text-secondary mt-space-4 max-w-[620px]">
          {t('sentence')}
        </p>
        <div role="search" className="mt-space-5 w-full max-w-[560px] min-w-0">
          <GlobalSearch />
        </div>
        <div className="mt-space-4 gap-x-space-6 gap-y-space-3 flex flex-wrap">
          <Link href={routes.dreps}>{t('browse')}</Link>
          <Link href={routes.aboutDreps}>{t('about')}</Link>
        </div>
      </section>
      <div className="lg:sticky-rail min-w-0 lg:col-span-5">{outlook}</div>
    </div>
  );
}
