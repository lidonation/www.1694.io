'use client';

import { useLocale, useNow, useTranslations } from 'next-intl';
import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { useRouter } from '@/navigation';
import { Alert } from '@/components/ui/Alert';
import { Breadcrumbs } from '@/components/ui/Breadcrumbs';
import { BreadcrumbRow } from '@/components/ui/BreadcrumbRow';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { Menu } from '@/components/ui/Menu';
import { useStickyTabs } from '@/hooks/useStickyTabs';
import { RouteNavigation } from '@/components/ui/RouteNavigation';
import { StatePanel } from '@/components/ui/StatePanel';
import { cx, focusRing } from '@/components/ui/classes';
import { DateValue } from '@/components/formatting/Values';
import { MetricsSource } from '@/components/metrics/GovernanceFigures';
import {
  analyticsHref,
  readAnalyticsAddress,
  writeAnalyticsQuery,
} from '@/lib/analyticsAddress';
import {
  DEFAULT_EPOCH_COUNT,
  epochPresets,
  type AnalyticsCalendar,
} from '@/lib/analyticsEpochs';
import { useRememberedAddressView } from '@/hooks/useSettings';
import { chartViewSetting } from '@/lib/settings/definitions';
import { isMetricsStale } from '@/lib/metricsFreshness';
import { AnalyticsPeriodControl } from './AnalyticsPeriodControl';
import { AnalyticsSections } from './AnalyticsSections';
import { Skeleton } from '@/components/ui/LoadingPlaceholder';
import type {
  AnalyticsContent,
  AnalyticsData,
  AnalyticsPeriod,
  AnalyticsTab,
  AnalyticsView,
} from './analytics.types';

export function AnalyticsFrame({
  tabs,
  calendar,
  data,
  refreshing,
  onRetry,
  content,
  snapshot,
  scopeControl,
}: {
  snapshot?: React.ReactNode;
  scopeControl?: React.ReactNode;
  tabs: readonly AnalyticsTab[];
  calendar: AnalyticsCalendar;
  data: AnalyticsData;
  refreshing: boolean;
  onRetry: () => void;
  content?: AnalyticsContent;
}) {
  const t = useTranslations('analytics');
  const shell = useTranslations('shell');
  const locale = useLocale();
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const now = useNow({ updateInterval: 60_000 }).getTime();
  const currentEpoch = data.status === 'ready' ? data.currentEpoch : null;
  const path = pathname.slice(locale.length + 1);
  const address = readAnalyticsAddress(
    path,
    new URLSearchParams(search),
    currentEpoch,
  );
  const tab = address.tab ?? 'treasury';
  const canonical = address.query.toString();
  const [notice, setNotice] = useState<{
    incoming: string;
    canonical: string;
    period: string;
    view: string;
  }>();
  const incomingKey = `${pathname}?${search}`;
  const noticeKey = `${pathname}?${canonical}`;
  const { droppedPeriod, droppedView, replace } = address;
  const periodNotice = droppedPeriod.join(', ');
  const viewNotice = droppedView.join(', ');
  // Keep a notice across the replacement, but not across unrelated navigation.
  if ((periodNotice || viewNotice) && notice?.incoming !== incomingKey) {
    setNotice({
      incoming: incomingKey,
      canonical: noticeKey,
      period: periodNotice,
      view: viewNotice,
    });
  } else if (notice && !replace && notice.canonical !== incomingKey) {
    setNotice(undefined);
  }

  useEffect(() => {
    if (
      !replace ||
      window.location.pathname !== pathname ||
      new URLSearchParams(window.location.search).toString() !== search
    )
      return;
    const suffix = canonical ? `?${canonical}` : '';
    window.history.replaceState(
      null,
      '',
      `${pathname}${suffix}${window.location.hash}`,
    );
  }, [canonical, pathname, replace, search]);

  const period =
    address.period ??
    (currentEpoch === null ? null : epochPresets(currentEpoch, calendar).year);
  const stale =
    data.status === 'ready' &&
    (data.refreshingFailed || isMetricsStale(data.metrics, now));
  const reportedPeriod =
    periodNotice || (notice?.canonical === incomingKey ? notice.period : '');
  const reportedView =
    viewNotice || (notice?.canonical === incomingKey ? notice.view : '');
  const endEpoch =
    stale && data.status === 'ready'
      ? (data.metrics.epoch ?? undefined)
      : undefined;
  const updatedAt =
    data.status === 'ready' && data.metrics.updatedAt
      ? Date.parse(data.metrics.updatedAt)
      : NaN;
  const relativeUpdate =
    Number.isFinite(updatedAt) && updatedAt <= now ? new Date(updatedAt) : null;

  const rememberView = useRememberedAddressView('view', chartViewSetting);
  function select(selection: {
    period?: AnalyticsPeriod;
    view?: AnalyticsView;
  }) {
    if (selection.view) rememberView(selection.view);
    const actual = new URLSearchParams(window.location.search);
    const current = readAnalyticsAddress(path, actual, currentEpoch);
    const query = writeAnalyticsQuery(current.query, selection).toString();
    setNotice(undefined);
    if (query === actual.toString()) return;
    const suffix = query ? `?${query}` : '';
    window.history.pushState(
      null,
      '',
      `${pathname}${suffix}${window.location.hash}`,
    );
  }

  let sourceNotice: ReactNode = null;
  if (data.status === 'ready')
    sourceNotice = (
      <div className="gap-x-space-3 gap-y-space-1 flex flex-wrap items-center">
        <MetricsSource metrics={data.metrics} now={now} stale={stale} />
      </div>
    );
  if (data.status === 'loading')
    sourceNotice = (
      <div
        className="gap-space-3 flex min-h-6 flex-wrap items-center"
        aria-hidden="true"
      >
        <Skeleton className="h-4 w-28" />
        <Skeleton className="h-4 w-40" />
      </div>
    );

  return (
    <div className="pt-space-6 pb-space-9" data-analytics="">
      <BreadcrumbRow notices={sourceNotice}>
        <Breadcrumbs
          items={[
            { label: shell('home'), href: '/' },
            { label: shell('analytics') },
          ]}
        />
      </BreadcrumbRow>
      <div className="mt-space-7 max-w-[45rem]">
        <h1 className="type-title-xl text-text-primary">
          {shell('analytics')}
        </h1>
        <p className="type-body-large text-text-secondary mt-space-2">
          {t('intro')}
        </p>
      </div>
      <h2 className="sr-only">{t(`tabs.${tab}`)}</h2>
      <AnalyticsNavigation tab={tab} tabs={tabs} query={address.query} />
      {data.status === 'error' ? (
        <>
          {scopeControl && (
            <div className="mt-space-5 flex justify-end">{scopeControl}</div>
          )}
          {snapshot}
          <div className="mt-space-5 max-w-[45rem]">
            <StatePanel
              headingLevel={2}
              title={t('loadError')}
              actions={[
                {
                  children: t('tryAgain'),
                  onClick: onRetry,
                  disabled: refreshing,
                },
              ]}
            >
              {t('loadErrorDescription')}
            </StatePanel>
          </div>
        </>
      ) : (
        <>
          {stale ? (
            <div className="mt-space-4 gap-space-3 flex flex-wrap items-center">
              <p className="type-body-small text-text-secondary">
                {relativeUpdate && endEpoch !== undefined ? (
                  <StaleDescription
                    date={relativeUpdate}
                    epoch={endEpoch}
                    now={now}
                  />
                ) : (
                  t('staleUnknown')
                )}
              </p>
              <Button
                variant="secondary"
                onClick={onRetry}
                disabled={refreshing}
              >
                {t('checkAgain')}
              </Button>
            </div>
          ) : null}
          <div className="mt-space-5 gap-space-3 grid" aria-live="polite">
            {reportedPeriod ? (
              <Alert
                kind="warning"
                announce={false}
                title={t('periodDroppedTitle')}
              >
                {t('periodDropped', {
                  input: reportedPeriod,
                  count: DEFAULT_EPOCH_COUNT,
                })}
              </Alert>
            ) : null}
            {reportedView ? (
              <Alert
                kind="warning"
                announce={false}
                title={t('viewDroppedTitle')}
              >
                {t('viewDropped', { input: reportedView })}
              </Alert>
            ) : null}
          </div>
          <div
            className={cx(
              'gap-space-4 shell:justify-between flex',
              scopeControl
                ? 'flex-wrap items-center'
                : 'shell:flex-row flex-col',
            )}
            data-analytics-controls=""
          >
            <AnalyticsPeriodControl
              period={period}
              currentEpoch={currentEpoch}
              calendar={calendar}
              onChange={(next) => select({ period: next })}
            />
            <div className="gap-space-3 flex flex-wrap items-center">
              {scopeControl}
              <div className="gap-space-2 flex flex-wrap items-center">
                <span className="type-label text-text-primary">
                  {t('showAs')}
                </span>
                <div
                  role="group"
                  aria-label={t('showAs')}
                  className="border-border-control bg-surface-raised rounded-pill p-space-1 flex max-w-full border"
                >
                  {(['chart', 'table'] as const).map((view) => (
                    <button
                      key={view}
                      type="button"
                      aria-pressed={view === address.view}
                      onClick={() => select({ view })}
                      className={cx(
                        'type-label text-text-primary rounded-pill not-aria-pressed:ui-hover:bg-state-hover aria-pressed:bg-action-primary aria-pressed:text-action-on-primary gap-space-2 px-space-3 flex min-h-11 items-center justify-center aria-pressed:font-semibold',
                        focusRing,
                      )}
                    >
                      {view === address.view ? (
                        <Icon name="check" size={16} />
                      ) : null}
                      {t(view === 'chart' ? 'charts' : 'table')}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
          {snapshot}
          <AnalyticsSections
            data={data}
            content={content}
            period={period}
            view={address.view}
            lastUpdatedEpoch={endEpoch}
            onRecordFrom={calendar.onRecordFrom}
            onRetry={onRetry}
            refreshing={refreshing}
            onPeriodChange={(next) => select({ period: next })}
          />
        </>
      )}
    </div>
  );
}

function AnalyticsNavigation({
  tab,
  tabs,
  query,
}: {
  tab: AnalyticsTab;
  tabs: readonly AnalyticsTab[];
  query: URLSearchParams;
}) {
  const t = useTranslations('analytics');
  const profile = useTranslations('profileFrame');
  const router = useRouter();
  const bar = useStickyTabs<HTMLDivElement>();
  const locale = useLocale();
  const items = tabs.map((value) => ({
    value,
    label: t(`tabs.${value}`),
    href: analyticsHref(value, query),
  }));
  return (
    <div
      ref={bar}
      className="mt-space-5 bg-surface-page tablet:py-0 py-space-2 sticky top-0 z-20"
    >
      <div className="tablet:block hidden">
        <RouteNavigation
          label={t('sections')}
          items={items.map((item) => ({
            ...item,
            href: `/${locale}${item.href}`,
          }))}
        />
      </div>
      <nav aria-label={t('sections')} className="tablet:hidden">
        <Menu
          trigger={profile('section', { tab: t(`tabs.${tab}`) })}
          align="start"
          selected={tab}
          items={items}
          onSelect={(value) => {
            const destination = items.find((item) => item.value === value);
            if (destination && destination.value !== tab)
              router.push(destination.href);
          }}
        />
      </nav>
    </div>
  );
}

function StaleDescription({
  date,
  epoch,
  now,
}: {
  date: Date;
  epoch: number;
  now: number;
}) {
  const t = useTranslations('analytics');
  return t.rich('staleDescription', {
    epoch,
    update: () => <DateValue value={date} now={now} hideEpoch />,
  });
}
