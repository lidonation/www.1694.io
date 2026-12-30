'use client';
import type { ReactNode } from 'react';
import { useFormatter } from 'next-intl';
import {
  NotAvailable,
  TrackingReading,
  TrackingUnavailable,
} from '@/components/budget/TreasuryTracking';
import { useTrackingTranslations } from '@/components/budget/useTrackingTranslations';
import { ChartCard } from '@/components/charts/ChartCard';
import type { ChartRow, ChartSeries } from '@/components/charts/chart.types';
import { Money, moneyValues } from '@/components/formatting/Money';
import type { TableColumn } from '@/components/ui/Table';
import { analyticsCalendar, epochBoundary } from '@/lib/analyticsEpochs';
import { readingProblem, unitAmount } from '@/lib/treasuryTracking';
import type { AnalyticsView } from './analytics.types';
import type {
  TreasuryAnalytics,
  TreasuryDistribution,
  TreasuryDistributionAsset,
  TreasuryDistributionPoint,
} from './treasury.types';
import { lovelaceRatio, lovelaceTotal } from './treasuryModel';
import { useTreasuryTranslations } from './useTreasuryTranslations';

/** Each has its own card, and nothing is converted between them. */
export const DISTRIBUTION_ASSETS = ['ADA', 'USDM', 'USDCx'] as const;
type Ticker = (typeof DISTRIBUTION_ASSETS)[number];
export const assetLabel = (ticker: Ticker) =>
  ticker === 'ADA' ? 'ada' : ticker;

type Flow = Exclude<keyof TreasuryDistributionPoint, 'epoch'>;
const FLOWS = [
  'received',
  'otherIn',
  'paid',
  'sentOut',
  'depositOut',
  'returned',
  'held',
] as const satisfies readonly Flow[];

/** Where the enacted money went, which says how much of it these charts can show. */
function Coverage({ coverage }: Pick<TreasuryDistribution, 'coverage'>) {
  const t = useTreasuryTranslations();
  const format = useFormatter();
  const { data } = coverage;
  const share = data && lovelaceRatio(data.contracts, data.enacted);
  if (!data || share === null)
    return data?.enacted === '0' ? null : (
      <p className="type-body-small">{t('contractsCoverageMissing')}</p>
    );
  const amount = (lovelace: string) =>
    ({ lovelace, context: 'headline' }) as const;
  return (
    <p className="type-body-small wrap-anywhere">
      {t.rich('contractsCoverage', {
        epoch: data.throughEpoch,
        // Only a whole share may read 100%.
        share: format.number(share < 1 ? Math.min(share, 0.999) : share, {
          style: 'percent',
          maximumFractionDigits: 1,
        }),
        ...moneyValues({
          enacted: amount(data.enacted),
          wallets: amount(data.wallets),
        }),
      })}
      {data.unrecognised !== '0' && (
        <>
          {' '}
          {t.rich(
            'contractsCoverageUnknown',
            moneyValues({ amount: amount(data.unrecognised) }),
          )}
        </>
      )}
    </p>
  );
}

/** Names each contract whose figures are missing, in place of a total of the others. */
export function DistributionProblem({
  ticker,
  distribution: { reading, unavailable, coverage },
}: {
  ticker: Ticker;
  distribution: TreasuryDistribution;
}) {
  const t = useTreasuryTranslations();
  const tracking = useTrackingTranslations();
  if (!unavailable.length)
    return (
      <TrackingUnavailable
        problem={readingProblem(reading) ?? 'not-read'}
        reading={reading}
      />
    );
  return (
    <div className="gap-space-4 mt-space-4 flex min-w-0 flex-col">
      <NotAvailable>{t('contractsNoTotal')}</NotAvailable>
      <ul className="gap-space-3 type-body-small flex min-w-0 flex-col">
        {unavailable.map(({ instanceId, name, reading: own }) => (
          <li key={instanceId} className="min-w-0">
            <p
              translate="no"
              className={
                name
                  ? 'type-body-strong wrap-anywhere'
                  : 'type-mono wrap-anywhere'
              }
            >
              {name ?? instanceId}
            </p>
            <p>{tracking(`problem.${readingProblem(own) ?? 'not-read'}`)}</p>
            <TrackingReading reading={own} />
          </li>
        ))}
      </ul>
      {ticker === 'ADA' && <Coverage coverage={coverage} />}
    </div>
  );
}

/** One asset of all treasury contracts together: money out, money in and what is left. */
export function DistributionChart({
  ticker,
  asset: { series: points, decimals },
  distribution: { flows, reading, coverage },
  period,
  network,
  view,
  retry,
  sourceCaption,
}: {
  ticker: Ticker;
  asset: TreasuryDistributionAsset;
  distribution: TreasuryDistribution;
  period: TreasuryAnalytics['period'];
  network: TreasuryAnalytics['network'];
  view: AnalyticsView;
  retry: () => void;
  sourceCaption: string;
}) {
  const t = useTreasuryTranslations();
  const tracking = useTrackingTranslations();
  const ada = ticker === 'ADA';
  const asset = assetLabel(ticker);
  const uncollected = flows.data?.uncollected;
  const label = (flow: Flow) =>
    flow === 'held' ? t('contractsHeld') : tracking(`flow.${flow}`);
  const rows = points.map((point): ChartRow => ({
    id: String(point.epoch),
    epoch: point.epoch,
    ended: epochBoundary(
      point.epoch + 1,
      analyticsCalendar[network],
    ).toISOString(),
    values: Object.fromEntries(
      FLOWS.map((flow) => [flow, unitAmount(point[flow], decimals)]),
    ),
  }));
  const money = (flow: Flow, row: ChartRow) => (
    <Money currency={ticker} value={row.values[flow]} context="signing" />
  );
  const columns: TableColumn<ChartRow>[] = [
    { key: 'epoch', header: t('epoch'), cell: (row) => row.epoch, mono: true },
    ...FLOWS.filter(
      (flow) =>
        // The Cardano treasury pays in ada only.
        (ada || flow !== 'received') &&
        (flow !== 'depositOut' || points.some((p) => p.depositOut !== '0')),
    ).map((flow) => ({
      key: flow,
      header: label(flow),
      cell: (row: ChartRow) => money(flow, row),
      mono: true,
      align: 'end' as const,
    })),
  ];
  const sum = (flow: Flow) => {
    const total = lovelaceTotal(points.map((point) => point[flow]));
    return {
      currency: ticker,
      context: 'headline' as const,
      value: total === null ? null : unitAmount(total, decimals),
    };
  };
  const last = rows.at(-1);
  const plot = (
    title: string,
    kind: 'bars' | 'line',
    shown: readonly Flow[],
    rest: {
      embedded?: boolean;
      sentence?: ReactNode;
      beforeChart?: ReactNode;
      children?: ReactNode;
    },
  ) => (
    <ChartCard
      title={title}
      kind={kind}
      stepped={kind === 'line'}
      startAtZero
      unit={asset}
      unitDescription={t('contractsUnit', { asset })}
      definition={t('d7b')}
      definitionsHref="#analytics-definitions"
      source={flows.source.name}
      sourceCaption={sourceCaption}
      onRecordFrom={flows.onRecordFrom ?? period.from}
      updatedEpoch={flows.source.latestEpoch}
      period={period}
      rows={rows}
      series={shown.map((flow): ChartSeries => ({
        key: flow,
        label: label(flow),
      }))}
      tableColumns={columns}
      view={view}
      onRetry={retry}
      embedded={rest.embedded}
      // The card says these once for its three plots.
      recordNotice={!rest.embedded}
      stale={!rest.embedded && flows.status === 'partial'}
      beforeChart={rest.beforeChart}
      sentence={() => rest.sentence}
    >
      {rest.children}
    </ChartCard>
  );
  return plot(
    t('contracts', { asset }),
    'bars',
    ['paid', 'sentOut', 'returned'],
    {
      sentence: t.rich('contractsSentence', {
        epoch: last?.epoch ?? period.to,
        ...moneyValues({
          paid: sum('paid'),
          sentOut: sum('sentOut'),
          returned: sum('returned'),
          held: {
            currency: ticker,
            context: 'headline',
            value: last?.values.held ?? null,
          },
        }),
      }),
      beforeChart: (
        <div className="gap-space-2 mb-space-3 flex min-w-0 flex-col">
          {ada && <Coverage coverage={coverage} />}
          {reading && <TrackingReading reading={reading} />}
          {view === 'chart' && rows.length > 0 && (
            <p className="type-label mt-space-3">{t('contractsOut')}</p>
          )}
        </div>
      ),
      children: (
        <>
          {/* One table has every figure, so the other two plots are not repeated as tables. */}
          {view === 'chart' && rows.length > 0 && (
            <>
              {plot(
                t(ada ? 'contractsIn' : 'contractsOtherIn', { asset }),
                'bars',
                ada ? ['received', 'otherIn'] : ['otherIn'],
                { embedded: true },
              )}
              {plot(t('contractsHeldPlot', { asset }), 'line', ['held'], {
                embedded: true,
              })}
            </>
          )}
          {ada && uncollected && uncollected !== '0' && (
            <p className="type-body-small mt-space-3">
              {tracking('uncollected')}:{' '}
              <Money lovelace={uncollected} context="signing" />
            </p>
          )}
        </>
      ),
    },
  );
}
