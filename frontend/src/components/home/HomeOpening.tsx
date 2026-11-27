'use client';

import { useState } from 'react';
import { useFormatter, useTranslations, useNow } from 'next-intl';
import { useRouter } from '@/navigation';
import { headerDestinations as routes } from '@/components/layout/header.types';
import { useGetMetricsQuery } from '@/hooks/useGetMetricsQuery';
import { isMetricsStale } from '@/lib/metricsFreshness';
import { CONFIGURED_NETWORK } from '@/constants/urls';
import { SearchField } from '@/components/ui/SearchField';
import { Button } from '@/components/ui/Button';
import { Link } from '@/components/ui/Link';
import { Badge } from '@/components/ui/Badge';
import { Alert } from '@/components/ui/Alert';
import { NetworkLabel } from '@/components/ui/NetworkLabel';
import {
  ActiveDRepsFigure,
  VotingPowerFigure,
  MetricRow,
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

export function GovernanceOutlook() {
  const t = useTranslations('homeOpening');
  const format = useFormatter();
  const {
    metrics,
    isMetricsLoading: loading,
    isMetricsError: error,
    isMetricsFetching,
    refetchMetrics,
  } = useGetMetricsQuery();
  const now = useNow({ updateInterval: 60000 }).getTime();
  const data = error || loading ? undefined : metrics;
  const stale = !loading && !error && isMetricsStale(data, now);
  const live = !stale && !loading && !error && (data?.liveProposals ?? 0) > 0;
  const updatedAt = data?.updatedAt ? Date.parse(data.updatedAt) : NaN;
  const knownTime = Number.isFinite(updatedAt) && updatedAt <= now;
  let provenance: React.ReactNode;
  if (data?.updatedAt && knownTime && typeof data.epoch === 'number') {
    provenance = (
      <time
        dateTime={data.updatedAt}
        title={format.dateTime(updatedAt, {
          dateStyle: 'medium',
          timeStyle: 'short',
          timeZone: 'UTC',
        })}
      >
        {t('updated', {
          epoch: data.epoch,
          relative: format.relativeTime(updatedAt, now),
        })}
      </time>
    );
  } else {
    const epoch =
      typeof data?.epoch === 'number'
        ? t('epochLabel', { epoch: data.epoch })
        : t('unknownEpoch');
    provenance = `${epoch} · ${t('unknownUpdate')}`;
  }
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
              {shortAda(data?.treasury?.withdrawn, format)} /{' '}
              {shortAda(data?.treasury?.balance, format)}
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
        <div className="flex flex-wrap items-center gap-2">
          <span className="type-caption text-text-secondary">
            {t('source')}
          </span>
          <NetworkLabel network={CONFIGURED_NETWORK} />
          {stale ? <Badge kind="warning">{t('stale')}</Badge> : null}
        </div>
        {!loading ? (
          <p className="type-caption text-text-secondary">{provenance}</p>
        ) : null}
        {stale ? (
          <>
            <p className="type-body-small text-text-secondary">
              {t('staleDescription')}
            </p>
            <RefetchButton
              label={t('checkAgain')}
              fetching={isMetricsFetching}
              onRefetch={refetchMetrics}
            />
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

export function HomeOpening() {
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
        <GovernanceOutlook />
      </div>
    </div>
  );
}
