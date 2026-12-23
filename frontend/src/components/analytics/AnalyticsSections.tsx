import { useTranslations } from 'next-intl';
import { Skeleton } from '@/components/ui/LoadingPlaceholder';
import { StatePanel } from '@/components/ui/StatePanel';
import { cx, focusRing } from '@/components/ui/classes';
import { EnclosingLandmark } from '@/components/ui/enclosingLandmark';
import type {
  AnalyticsChart,
  AnalyticsContent,
  AnalyticsData,
  AnalyticsPeriod,
  AnalyticsView,
} from './analytics.types';

type Props = {
  data: AnalyticsData;
  content?: AnalyticsContent;
  period: AnalyticsPeriod | null;
  view: AnalyticsView;
  lastUpdatedEpoch?: number;
  onRecordFrom: number;
  onRetry: () => void;
  refreshing: boolean;
  onPeriodChange: (period: AnalyticsPeriod) => void;
};

export function AnalyticsSections(props: Props) {
  const { content, data, period, onRecordFrom, onPeriodChange } = props;
  const t = useTranslations('analytics');
  const charts = content?.charts ?? [];
  const figures = content?.figures ?? [];
  const missing =
    data.status === 'ready' ? (data.unavailableSources ?? []) : [];
  const loading = data.status === 'loading';
  const withoutCharts =
    charts.length === 0 && data.status === 'ready' ? period : null;
  const beforeRecord = withoutCharts && withoutCharts.to < onRecordFrom;
  return (
    <div className="mt-space-6 gap-space-6 flex flex-col">
      <div className="gap-space-5 min-[96rem]:grid min-[96rem]:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="gap-space-6 flex min-w-0 flex-col">
          {figures.length ? (
            <section aria-labelledby="analytics-figures">
              <h2 id="analytics-figures" className="sr-only">
                {t('keyFigures')}
              </h2>
              <dl
                aria-busy={loading}
                className="gap-x-space-5 gap-y-space-4 shell:grid-cols-4 grid grid-cols-2"
              >
                {figures.map(({ label, value, detail, source }) => {
                  const unavailable =
                    source !== undefined && missing.includes(source);
                  const figure = unavailable ? '—' : value;
                  return (
                    <div
                      key={label}
                      className="border-border-subtle before:bg-accent pt-space-2 relative min-w-0 border-t wrap-anywhere before:absolute before:inset-s-0 before:-top-0.5 before:h-0.75 before:w-10"
                    >
                      <dt className="type-caption text-text-secondary">
                        {label}
                      </dt>
                      <dd className="type-title-xl text-text-primary tabular-nums">
                        {loading ? (
                          <Skeleton className="h-10 w-full max-w-28" />
                        ) : (
                          figure
                        )}
                      </dd>
                      {!loading && (unavailable || detail) ? (
                        <dd className="type-caption text-text-secondary">
                          {unavailable ? t('figureUnavailable') : detail}
                        </dd>
                      ) : null}
                    </div>
                  );
                })}
              </dl>
            </section>
          ) : null}
          {charts.length ? (
            <section aria-labelledby="analytics-charts">
              <h2 id="analytics-charts" className="sr-only">
                {t('charts')}
              </h2>
              <div
                className={
                  content?.pairedCharts
                    ? 'gap-space-5 shell:grid-cols-2 grid'
                    : 'gap-space-5 shell:columns-2'
                }
              >
                {charts.map((chart, index) => (
                  <section
                    key={chart.id}
                    id={chart.id}
                    tabIndex={-1}
                    aria-label={chart.title}
                    className={cx(
                      'min-w-0 scroll-mt-12 break-inside-avoid',
                      // The grid gap already spaces rows; columns need a margin.
                      !content?.pairedCharts && 'mb-space-5',
                      (chart.fullWidth ?? index === 0) &&
                        (content?.pairedCharts
                          ? 'shell:col-span-2'
                          : 'shell:[column-span:all]'),
                      focusRing,
                    )}
                  >
                    <EnclosingLandmark.Provider value={chart.title}>
                      <ChartRegion
                        {...props}
                        chart={chart}
                        fullWidth={chart.fullWidth ?? index === 0}
                      />
                    </EnclosingLandmark.Provider>
                  </section>
                ))}
              </div>
            </section>
          ) : null}
          {beforeRecord && data.status === 'ready' ? (
            <BeforeRecord
              firstEpoch={onRecordFrom}
              currentEpoch={data.currentEpoch}
              onPeriodChange={onPeriodChange}
            />
          ) : null}
          {withoutCharts && !beforeRecord ? (
            <p className="type-body-small text-text-secondary border-border-subtle pt-space-4 border-t">
              {t('figuresNotPublished')}
            </p>
          ) : null}
          {!charts.length && loading ? (
            <p role="status" className="type-body-small text-text-secondary">
              {t('loading')}
            </p>
          ) : null}
        </div>
        <aside className="border-border-subtle gap-space-5 ps-space-5 sticky top-[calc(var(--sticky-tabs-height,0px)_+_1.5rem)] hidden max-h-[calc(100dvh_-_3rem_-_var(--sticky-tabs-height,0px))] min-w-0 flex-col self-start overflow-y-auto border-s min-[96rem]:flex">
          {charts.length ? (
            <nav aria-labelledby="analytics-jump">
              <h2
                id="analytics-jump"
                className="type-title-sm text-text-primary"
              >
                {t('onThisTab')}
              </h2>
              <ul className="mt-space-2">
                {charts.map(({ id, title }) => (
                  <li key={id}>
                    <a
                      href={`#${id}`}
                      className={cx(
                        'type-body-small text-action-primary ui-hover:underline flex min-h-11 items-center wrap-anywhere',
                        focusRing,
                      )}
                    >
                      {title}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
          ) : null}
          <section aria-labelledby="analytics-about">
            <h2
              id="analytics-about"
              className="type-title-sm text-text-primary"
            >
              {t('aboutFigures')}
            </h2>
            <dl className="type-body-small text-text-secondary gap-space-2 mt-space-2 grid">
              <div>
                <dt className="text-text-primary font-semibold">
                  {t('derived')}
                </dt>
                <dd>{t('derivedDescription')}</dd>
              </div>
              <div>
                <dt className="text-text-primary font-semibold">
                  {t('curated')}
                </dt>
                <dd>{t('curatedDescription')}</dd>
              </div>
            </dl>
          </section>
        </aside>
      </div>
      {content?.definitions?.length ? (
        <section aria-labelledby="analytics-definitions">
          <h2
            id="analytics-definitions"
            className="type-title-md text-text-primary"
          >
            {t('definitions')}
          </h2>
          <dl className="gap-space-5 mt-space-4 tablet:grid-cols-2 grid min-[96rem]:grid-cols-3">
            {content.definitions.map(({ term, description }) => (
              <div key={term} className="min-w-0 wrap-anywhere">
                <dt className="type-body-strong text-text-primary">{term}</dt>
                <dd className="type-body-small text-text-secondary mt-1">
                  {description}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      ) : null}
    </div>
  );
}

function ChartRegion({
  chart,
  fullWidth,
  data,
  period,
  view,
  lastUpdatedEpoch,
  onRetry,
  refreshing,
  onPeriodChange,
}: Props & { chart: AnalyticsChart; fullWidth: boolean }) {
  const t = useTranslations('analytics');
  if (data.status === 'ready' && period) {
    if (data.unavailableSources?.includes(chart.source)) {
      return (
        <StatePanel
          title={t('chartUnavailable')}
          actions={[
            { children: t('tryAgain'), onClick: onRetry, disabled: refreshing },
          ]}
        >
          {t('failedSources', { sources: chart.source })}
        </StatePanel>
      );
    }
    if (period.to < chart.firstEpoch) {
      return (
        <BeforeRecord
          firstEpoch={chart.firstEpoch}
          currentEpoch={data.currentEpoch}
          onPeriodChange={onPeriodChange}
        />
      );
    }
    if (lastUpdatedEpoch !== undefined && period.from > lastUpdatedEpoch) {
      return (
        <StatePanel title={t('noData')}>
          {t('noDataAfter', { epoch: lastUpdatedEpoch })}
        </StatePanel>
      );
    }
    return (
      <div data-content-reveal>
        {chart.render({ view, period, lastUpdatedEpoch })}
      </div>
    );
  }
  if (data.status !== 'loading') return null;
  return (
    <div
      className="border-border-subtle bg-surface-raised rounded-medium p-space-5 border"
      aria-busy="true"
    >
      <h3 className="type-title-sm text-text-primary">{chart.title}</h3>
      <p className="type-caption text-text-secondary">{chart.unit}</p>
      <p role="status" className="sr-only">
        {t('loadingChart', { chart: chart.title })}
      </p>
      <div
        aria-hidden="true"
        className={cx(
          'mt-space-4 flex h-50 flex-col justify-end gap-3',
          fullWidth ? 'tablet:h-70' : 'tablet:h-60',
        )}
      >
        {view === 'table' ? (
          ['header', 'first', 'second', 'third', 'fourth'].map((row) => (
            <Skeleton key={row} className="h-8 w-full" />
          ))
        ) : (
          <>
            <div className="border-border-subtle flex flex-1 items-end justify-around gap-3 border-s border-b px-4">
              {['h-1/3', 'h-1/2', 'h-2/5', 'h-3/5', 'h-4/5', 'h-2/3'].map(
                (height) => (
                  <Skeleton
                    key={height}
                    className={cx('w-full max-w-10', height)}
                  />
                ),
              )}
            </div>
            <div className="flex justify-around">
              <Skeleton className="h-3 w-12" />
              <Skeleton className="h-3 w-12" />
              <Skeleton className="h-3 w-12" />
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function BeforeRecord({
  firstEpoch,
  currentEpoch,
  onPeriodChange,
}: {
  firstEpoch: number;
  currentEpoch: number;
  onPeriodChange: Props['onPeriodChange'];
}) {
  const t = useTranslations('analytics');
  return (
    <StatePanel
      title={t('noData')}
      actions={
        firstEpoch <= currentEpoch
          ? [
              {
                children: t('showFrom', { epoch: firstEpoch }),
                onClick: () =>
                  onPeriodChange({ from: firstEpoch, to: currentEpoch }),
              },
            ]
          : []
      }
    >
      {t('noDataBefore', { epoch: firstEpoch })}
    </StatePanel>
  );
}
