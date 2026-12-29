'use client';
import { useFormatter, useLocale, useNow, useTranslations } from 'next-intl';
import { moneyValues } from '@/components/formatting/Money';
import { ChartCard } from '@/components/charts/ChartCard';
import { ChartDataTable } from '@/components/charts/ChartDataTable';
import { formatChartValue } from '@/components/charts/chartGeometry';
import { seriesColors, SeriesMark } from '@/components/charts/SeriesMark';
import type { ChartCardProps, ChartRow } from '@/components/charts/chart.types';
import { analyticsCalendar, epochBoundary } from '@/lib/analyticsEpochs';
import { isMetricsStale } from '@/lib/metricsFreshness';
import { CONFIGURED_NETWORK } from '@/constants/urls';
import {
  DelegatingAddressesChart,
  lovelaceToAda,
} from './DRepAnalyticsContent';
import type { AnalyticsContent } from './analytics.types';
import type { DelegationAnalyticsResponse as Response } from './delegationAnalytics.types';
const calendar = analyticsCalendar[CONFIGURED_NETWORK];
const keys = ['staked', 'changes', 'sizes', 'delegators', 'history'] as const;
const definitions = [
  'epoch',
  'governance',
  'automatic',
  'stake',
  'delegator',
  'movement',
  'bands',
] as const;
const movements = ['first', 'changed', 'removed'] as const;
const movementLabel = {
  first: 'first',
  changed: 'change',
  removed: 'removed',
} as const;
const sourceKey = {
  staked: 'stakedAda',
  changes: 'changes',
  sizes: 'sizes',
  delegators: 'delegators',
  history: 'sizes',
} as const;
// Backend reasons for an unavailable series that a retry cannot fix: the gateway
// cannot reproduce the series, the network disables it, or the period holds only
// the open epoch (docs/specs/625-gateway-analytics.md). These show the empty
// state; any other reason is a failure and keeps the retry.
const noDataReasons = new Set<string | null | undefined>([
  'gateway_stake_split_not_equivalent',
  'gateway_delegation_movements_not_reproducible',
  'gateway_size_bands_not_available',
  'delegation_count_disabled',
  'latest_epoch_not_settled',
]);
const ada = (value: string | null | undefined) =>
  value === null || value === undefined ? null : lovelaceToAda(value);
const ratio = (value: bigint, total: bigint) =>
  total > BigInt(0)
    ? Number((value * BigInt(1_000_000)) / total) / 10_000
    : null;

export function useDelegationContent(
  response: Response | undefined,
  onRetry: () => void,
): AnalyticsContent {
  const t = useTranslations('analytics.delegation');
  const format = useFormatter();
  const locale = useLocale();
  const now = useNow({ updateInterval: 60_000 }).getTime();
  const count = (v: number | null | undefined) =>
    v === null || v === undefined ? '—' : format.number(v);
  const percent = (v: number | null | undefined) =>
    v === null || v === undefined
      ? '—'
      : format.number(v / 100, {
          style: 'percent',
          minimumFractionDigits: 1,
          maximumFractionDigits: 1,
        });
  const money = (lovelace: string | null | undefined) =>
    ({ lovelace, context: 'headline' }) as const;
  const last = response?.period.to ?? 0;
  // Key figures read each series at the period's last epoch. When that epoch is
  // only not settled yet (the backend reports no gap before it), they read the
  // newest settled epoch instead; a missing settled epoch stays missing.
  const newest = <T extends { epoch: number }>(
    series: { status: string; reason?: string | null; points: T[] } | undefined,
  ) => {
    if (!series || series.status === 'unavailable') return undefined;
    if (series.reason !== 'latest_epoch_not_settled')
      return series.points.find((p) => p.epoch === last);
    return series.points.reduce<T | undefined>(
      (found, p) =>
        p.epoch <= last && (!found || p.epoch > found.epoch) ? p : found,
      undefined,
    );
  };
  const staked = newest(response?.stakedAda);
  const withDelegation = staked
    ? BigInt(staked.delegatedToDReps) + BigInt(staked.automaticOptions)
    : null;
  const stakedShare =
    staked && withDelegation !== null
      ? ratio(withDelegation, BigInt(staked.total))
      : null;
  const delegates =
    response?.delegators.status === 'unavailable'
      ? []
      : (response?.delegators.points ?? []);
  const latestDelegators = newest(response?.delegators)?.count;
  const firstDelegators = delegates.find(
    (p) => p.epoch === response?.period.from,
  )?.count;
  const size =
    response?.sizes.reason === 'latest_epoch_not_settled'
      ? newest(response.sizes)
      : response?.sizes.status !== 'unavailable' &&
          response?.latestSize?.epoch === last
        ? response.latestSize
        : undefined;
  const small = size?.bands.find((b) => b.id === 'under500');
  const changes =
    response?.changes.status === 'unavailable'
      ? undefined
      : response?.changedInPeriod;
  const bands = response?.sizeBands ?? [];
  const row = (epoch: number, values: ChartRow['values']): ChartRow => ({
    id: String(epoch),
    epoch,
    ended: epochBoundary(epoch + 1, calendar).toISOString(),
    values,
  });
  const points = <T extends { epoch: number }>(
    data: T[] | undefined,
    from: number,
    to: number,
  ) =>
    (data ?? [])
      .filter((p) => p.epoch >= from && p.epoch <= to)
      .sort((a, b) => a.epoch - b.epoch);
  return {
    figures: [
      {
        label: t('withDelegation'),
        value: percent(stakedShare),
        detail:
          staked && withDelegation !== null
            ? t.rich(
                'stakedAmounts',
                moneyValues({
                  delegated: money(String(withDelegation)),
                  total: money(staked.total),
                }),
              )
            : undefined,
      },
      {
        label: t('delegators'),
        value: count(latestDelegators),
        detail:
          latestDelegators !== undefined && firstDelegators !== undefined
            ? t('delta', { value: count(latestDelegators - firstDelegators) })
            : undefined,
      },
      {
        label: t('changed'),
        value: count(changes?.addresses),
        detail: t.rich(
          'moved',
          moneyValues({ value: money(changes?.lovelace) }),
        ),
      },
      {
        label: t('small'),
        value: percent(small?.delegatorShare),
        detail: t('adaShare', { value: percent(small?.lovelaceShare) }),
      },
    ],
    definitions: definitions.map((key) => ({
      term: t(`definitions.${key}`),
      description: t(`definitions.${key}Body`),
    })),
    charts: keys.map((key, index) => {
      const s = response?.[sourceKey[key]];
      const unit = {
        staked: 'adaUnit',
        changes: 'changesUnit',
        sizes: 'sizeUnit',
        delegators: 'countUnit',
        history: 'countUnit',
      }[key] as 'adaUnit' | 'changesUnit' | 'sizeUnit' | 'countUnit';
      const unavailable = s?.status === 'unavailable';
      const noData = unavailable && noDataReasons.has(s.reason);
      return {
        id: `delegation-${key}`,
        title: t(key),
        unit: t(unit),
        source: s?.source ?? '',
        firstEpoch: s?.onRecordFromEpoch ?? calendar.governanceFrom,
        fullWidth: index === 0,
        render: ({ view, period }) => {
          const to = Math.min(period.to, s?.latestEpoch ?? period.to);
          const sourceRows: ChartRow[] = [];
          let series: ChartCardProps['series'];
          switch (key) {
            case 'staked':
              sourceRows.push(
                ...points(response?.stakedAda.points, period.from, to).map(
                  (p) =>
                    row(p.epoch, {
                      delegatedToDReps: ada(p.delegatedToDReps),
                      automaticOptions: ada(p.automaticOptions),
                      noGovernanceDelegation: ada(p.noGovernanceDelegation),
                    }),
                ),
              );
              series = (
                [
                  'delegatedToDReps',
                  'automaticOptions',
                  'noGovernanceDelegation',
                ] as const
              ).map((k) => ({ key: k, label: t(k) }));
              break;
            case 'changes':
              sourceRows.push(
                ...points(response?.changes.points, period.from, to).map((p) =>
                  row(
                    p.epoch,
                    Object.fromEntries(
                      movements.map((m) => [m, p[m].addresses]),
                    ),
                  ),
                ),
              );
              series = movements.map((m) => ({
                key: m,
                label: t(movementLabel[m]),
              }));
              break;
            case 'delegators':
              sourceRows.push(
                ...points(response?.delegators.points, period.from, to).map(
                  (p) => row(p.epoch, { addresses: p.count }),
                ),
              );
              series = [{ key: 'addresses', label: t('delegators') }];
              break;
            default:
              sourceRows.push(
                ...points(response?.sizes.points, period.from, to).map((p) =>
                  row(
                    p.epoch,
                    Object.fromEntries(
                      bands.map((b) => [
                        b.id,
                        p.bands.find((x) => x.id === b.id)?.addresses ?? null,
                      ]),
                    ),
                  ),
                ),
              );
              series = bands.map((b) => ({ key: b.id, label: t(b.id) }));
          }
          const common: ChartCardProps = {
            title: t(key),
            kind: (
              {
                staked: 'bands',
                changes: 'bars',
                sizes: 'line',
                delegators: 'line',
                history: 'bands',
              } as const
            )[key],
            unit: key === 'staked' ? 'ada' : 'count',
            rows: sourceRows,
            series,
            period,
            view,
            definition: t(
              `definitions.${({ staked: 'governance', changes: 'movement', sizes: 'bands', delegators: 'delegator', history: 'bands' } as const)[key]}Body`,
            ),
            definitionsHref: '#analytics-definitions',
            unitDescription: t(unit),
            source: s?.source ?? '—',
            onRecordFrom: s?.onRecordFromEpoch ?? calendar.governanceFrom,
            recordStartKnown:
              s?.onRecordFromEpoch !== null &&
              s?.onRecordFromEpoch !== undefined,
            updatedEpoch: s?.latestEpoch ?? null,
            dataThroughEpoch: s?.latestEpoch ?? undefined,
            onRetry,
            status: unavailable && !noData ? 'error' : 'ready',
            stale:
              typeof s?.latestEpoch === 'number' &&
              isMetricsStale(
                {
                  epoch: s?.latestEpoch,
                  chainEpoch: response?.chainEpoch,
                  updatedAt: s?.updatedAt,
                },
                now,
              ),
            sentence: ({ rows, format: fmt }) => {
              switch (key) {
                case 'staked': {
                  const epoch = rows.at(-1)?.epoch ?? last;
                  const point = response?.stakedAda.points.find(
                    (p) => p.epoch === epoch,
                  );
                  return t('stakedSentence', {
                    epoch,
                    value: percent(
                      point
                        ? ratio(
                            BigInt(point.delegatedToDReps) +
                              BigInt(point.automaticOptions),
                            BigInt(point.total),
                          )
                        : null,
                    ),
                  });
                }
                case 'changes':
                  return t.rich('changesSentence', {
                    value: count(changes?.addresses),
                    ...moneyValues({ ada: money(changes?.lovelace) }),
                  });
                case 'sizes':
                  return t('sizeSentence', {
                    epoch: last,
                    value: percent(small?.delegatorShare),
                  });
                case 'delegators':
                  return t('delegatorSentence', {
                    epoch: rows.at(-1)?.epoch ?? last,
                    value: fmt(rows.at(-1)?.values.addresses ?? null),
                  });
                default:
                  return t('historySentence', {
                    epoch: rows.at(-1)?.epoch ?? last,
                  });
              }
            },
          };
          if (key === 'changes') {
            const children = (['addresses', 'ada'] as const).map((mode) => {
              const rows = points(
                response?.changes.points,
                period.from,
                to,
              ).map((p) =>
                row(
                  p.epoch,
                  Object.fromEntries(
                    movements.map((m) => [
                      m,
                      mode === 'addresses'
                        ? p[m].addresses
                        : ada(p[m].lovelace),
                    ]),
                  ),
                ),
              );
              return (
                <ChartCard
                  key={mode}
                  {...common}
                  embedded
                  title={t(mode)}
                  rows={rows}
                  unit={mode === 'addresses' ? 'count' : 'ada'}
                  tableContent={
                    <ChartDataTable
                      caption={t(mode)}
                      columns={[
                        {
                          key: 'epoch',
                          header: t('epoch'),
                          cell: (r) => r.epoch,
                          mono: true,
                        },
                        {
                          key: 'ended',
                          header: t('ended'),
                          cell: (r) =>
                            format.dateTime(new Date(r.ended), {
                              day: 'numeric',
                              month: 'long',
                              year: 'numeric',
                              timeZone: 'UTC',
                            }),
                        },
                        ...movements.map((m) => ({
                          key: m,
                          header: t(movementLabel[m]),
                          cell: (r: ChartRow) => {
                            if (mode === 'addresses')
                              return count(r.values[m] as number | null);
                            return formatChartValue(r.values[m], 'ada', locale);
                          },
                          mono: true,
                          align: 'end' as const,
                        })),
                      ]}
                      rows={rows.toReversed()}
                      rowKey={(r) => r.id}
                      preview={{
                        rows: 6,
                        showAllLabel: t('showAllChanges', {
                          count: rows.length,
                        }),
                      }}
                    />
                  }
                />
              );
            });
            // Embedded cards carry the real series; the outer card only owns the shared sentence/source.
            common.series = [{ key: 'total', label: t('changes') }];
            // The wrapper needs only a presence marker, not a sum: each child
            // independently handles unknown counts and amounts in its own series.
            common.rows = points(response?.changes.points, period.from, to).map(
              (p) =>
                row(p.epoch, {
                  total: movements.some(
                    (m) => p[m].addresses !== null || p[m].lovelace !== null,
                  )
                    ? 1
                    : null,
                }),
            );
            common.chartContent = <>{children}</>;
            common.tableContent = <>{children}</>;
          }
          if (key === 'sizes') {
            const shown =
              size && size.epoch >= period.from && size.epoch <= to
                ? bands.flatMap((b) => {
                    const p = size.bands.find((x) => x.id === b.id);
                    return p ? [p] : [];
                  })
                : [];
            common.rows = shown.length
              ? [
                  row(size!.epoch, {
                    total: 1,
                  }),
                ]
              : [];
            common.series = [{ key: 'total', label: t('sizes') }];
            common.unit = 'percent';
            common.chartContent = (
              <ul className="space-y-space-5 @container">
                {shown.map((b) => (
                  <li
                    data-size-band={b.id}
                    key={b.id}
                    className="space-y-space-2"
                  >
                    <p className="type-caption-strong">
                      {t(`bandsLong.${b.id}`)}
                    </p>
                    <div className="gap-space-3 grid @min-[440px]:grid-cols-2">
                      {(['delegatorShare', 'lovelaceShare'] as const).map(
                        (k) => (
                          <div key={k}>
                            <p className="type-caption text-text-secondary gap-space-2 flex items-start">
                              <svg
                                aria-hidden="true"
                                width="16"
                                height="16"
                                className="shrink-0"
                                style={{
                                  color:
                                    seriesColors[
                                      k === 'delegatorShare' ? 0 : 1
                                    ],
                                }}
                              >
                                <SeriesMark
                                  index={k === 'delegatorShare' ? 0 : 1}
                                />
                              </svg>
                              <span>
                                {k === 'delegatorShare'
                                  ? t('bandDelegators', {
                                      value: count(b.addresses),
                                      share: percent(b[k]),
                                    })
                                  : t.rich('bandAda', {
                                      ...moneyValues({
                                        value: money(b.lovelace),
                                      }),
                                      share: percent(b[k]),
                                    })}
                              </span>
                            </p>
                            {b[k] !== null ? (
                              <svg
                                aria-hidden="true"
                                viewBox="0 0 100 8"
                                preserveAspectRatio="none"
                                className="mt-space-1 h-2 w-full"
                              >
                                <rect
                                  width="100"
                                  height="8"
                                  fill="var(--surface-sunken)"
                                />
                                <rect
                                  data-size-share={k}
                                  width={b[k]}
                                  height="8"
                                  fill={
                                    seriesColors[k === 'delegatorShare' ? 0 : 1]
                                  }
                                />
                              </svg>
                            ) : null}
                          </div>
                        ),
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            );
            common.tableContent = (
              <ChartDataTable
                caption={t('sizes')}
                columns={[
                  { key: 'band', header: t('band'), cell: (b) => t(b.id) },
                  {
                    key: 'delegators',
                    header: t('shareDelegators'),
                    cell: (b) => percent(b.delegatorShare),
                    mono: true,
                    align: 'end',
                  },
                  {
                    key: 'ada',
                    header: t('shareAda'),
                    cell: (b) => percent(b.lovelaceShare),
                    mono: true,
                    align: 'end',
                  },
                ]}
                rows={shown}
                rowKey={(b) => b.id}
              />
            );
          }
          const Card =
            key === 'delegators' ? DelegatingAddressesChart : ChartCard;
          return (
            <>
              <Card {...common} />
              {s?.status === 'partial' ? (
                <p className="type-caption text-text-secondary mt-space-2">
                  {t('partial')}
                </p>
              ) : null}
              {s && !unavailable && s.onRecordFromEpoch === null ? (
                <p className="type-caption text-text-secondary mt-space-2">
                  {t('unknownCoverage')}
                </p>
              ) : null}
            </>
          );
        },
      };
    }),
  };
}
