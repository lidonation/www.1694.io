'use client';

import { useState } from 'react';
import { useFormatter, useTranslations, useNow } from 'next-intl';
import { useRouter } from '@/navigation';
import { headerDestinations as routes } from '@/components/layout/header.types';
import { useGetMetricsQuery } from '@/hooks/useGetMetricsQuery';
import { isMetricsStale } from '@/lib/metricsFreshness';
import { SearchField } from '@/components/ui/SearchField';
import { Button } from '@/components/ui/Button';
import { Link } from '@/components/ui/Link';
import { Alert } from '@/components/ui/Alert';
import {
  ActiveDRepsFigure,
  VotingPowerFigure,
  MetricRow,
  MetricsSource,
  formatCount,
  shortAda,
} from '@/components/metrics/GovernanceFigures';
import './home.css';

function RefetchButton({
  label,
  fetching,
  onRefetch,
}: {
  label: string;
  fetching: boolean;
  onRefetch: () => unknown;
}) {
  return (
    <Button
      variant="secondary"
      disabled={fetching}
      onClick={() => void onRefetch()}
    >
      {label}
    </Button>
  );
}

export function GovernanceOutlook({
  initialUnavailable = false,
}: {
  initialUnavailable?: boolean;
}) {
  const format = useFormatter();
  const t = useTranslations('homeOpening');
  const {
    metrics,
    isMetricsLoading: queryLoading,
    isMetricsError: queryError,
    isMetricsFetching,
    refetchMetrics,
  } = useGetMetricsQuery('home');
  const now = useNow({ updateInterval: 60000 }).getTime();
  const data = metrics;
  // A server failure stays an error until a real client response arrives.
  const error = queryError || (initialUnavailable && !data);
  const loading = queryLoading && !error;
  // Retained figures after a failed refresh are stale; otherwise use provenance.
  const stale = !loading && (error ? !!data : isMetricsStale(data, now));
  const live = !stale && !loading && !error && (data?.liveProposals ?? 0) > 0;
  return (
    <section
      aria-labelledby="governance-outlook"
      className="bg-surface-raised border-border-subtle rounded-large p-space-5 min-w-0 border"
    >
      <h2
        id="governance-outlook"
        className="type-title-sm text-text-primary mb-space-4"
      >
        {t('outlook')}
      </h2>
      {loading ? (
        <p role="status" className="type-body-small text-text-secondary mb-3">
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
              <span data-live={live} className="home-live">
                <span aria-hidden="true" className="home-live-dot" />
                <span className="home-live-number">
                  {formatCount(data?.liveProposals, format)}
                </span>
              </span>{' '}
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
            <p className="type-caption text-text-secondary mt-1">
              {t('treasuryEpoch', { epoch: data.treasury.epoch })}
            </p>
          ) : null}
        </div>
      </div>
      {error ? (
        <div className="my-3 flex flex-col items-start gap-3">
          <Alert kind="danger" title={t('error')}>
            {t('errorDescription')}
          </Alert>
          <RefetchButton
            label={t('tryAgain')}
            fetching={isMetricsFetching}
            onRefetch={refetchMetrics}
          />
        </div>
      ) : null}
      <div className="mt-space-4 flex flex-col items-start gap-2">
        <MetricsSource
          metrics={data}
          loading={loading}
          stale={stale}
          now={now}
        />
        {stale ? (
          <>
            <p className="type-body-small text-text-secondary">
              {t('staleDescription')}
            </p>
            {error ? null : (
              <RefetchButton
                label={t('checkAgain')}
                fetching={isMetricsFetching}
                onRefetch={refetchMetrics}
              />
            )}
          </>
        ) : null}
        <div className="mt-space-3">
          <Button variant="secondary" href={routes.analytics}>
            {t('analytics')}
          </Button>
        </div>
      </div>
    </section>
  );
}

export function HomeOpening({
  initialUnavailable = false,
}: {
  initialUnavailable?: boolean;
}) {
  const t = useTranslations('homeOpening');
  const router = useRouter();
  const [query, setQuery] = useState('');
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
        <form
          role="search"
          aria-label={t('searchLabel')}
          className="mt-space-5 flex min-w-0 flex-col gap-3 sm:flex-row"
          onSubmit={(event) => {
            event.preventDefault();
            const params = new URLSearchParams();
            if (query.trim()) params.set('s', query.trim());
            router.push(`${routes.dreps}${params.size ? `?${params}` : ''}`);
          }}
        >
          <div className="w-full max-w-[460px]">
            <SearchField
              label={t('searchLabel')}
              placeholder={t('placeholder')}
              name="s"
              value={query}
              onValueChange={setQuery}
            />
          </div>
          <Button type="submit">{t('search')}</Button>
        </form>
        <div className="mt-space-4 gap-x-space-6 flex flex-wrap gap-y-3">
          <Link href={routes.dreps}>{t('browse')}</Link>
          <Link href={routes.aboutDreps}>{t('about')}</Link>
        </div>
      </section>
      <div className="min-w-0 lg:col-span-5">
        <GovernanceOutlook initialUnavailable={initialUnavailable} />
      </div>
    </div>
  );
}
