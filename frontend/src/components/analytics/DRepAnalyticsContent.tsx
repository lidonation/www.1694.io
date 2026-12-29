'use client';

import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { moneyValues } from '@/components/formatting/Money';
import { ChartCard } from '@/components/charts/ChartCard';
import type {
  ChartCardProps,
  ChartRow,
  ChartValue,
} from '@/components/charts/chart.types';
import { shortAda, formatCount } from '@/components/metrics/GovernanceFigures';
import { Link } from '@/navigation';
import { externalUrl } from '@/lib/external/urls';
import { analyticsCalendar, epochBoundary } from '@/lib/analyticsEpochs';
import type { DRepPopulationSnapshot } from '@/services/requests/getDRepPopulation';
import { CONFIGURED_NETWORK } from '@/constants/urls';
import type { AnalyticsContent, AnalyticsPeriod } from './analytics.types';
import type {
  DRepAnalyticsResponse,
  DRepPopulationMode,
  DRepSeries,
} from './drepAnalytics.types';

export function useDRepTranslations() {
  return useTranslations('analytics.dreps');
}
export function lovelaceToAda(value: string) {
  const amount = BigInt(value);
  return `${amount / BigInt('1000000')}.${(amount % BigInt('1000000')).toString().padStart(6, '0')}`;
}
const end = (epoch: number) =>
  epochBoundary(epoch + 1, analyticsCalendar[CONFIGURED_NETWORK]).toISOString();
const at = <T extends { epoch: number }>(
  points: readonly T[] | undefined,
  epoch: number,
) => points?.find((point) => point.epoch === epoch);

const latestOf = (...epochs: (number | null | undefined)[]) => {
  const known = epochs.filter((epoch) => typeof epoch === 'number');
  return known.length ? Math.max(...known) : null;
};

export function DelegatingAddressesChart(props: ChartCardProps) {
  return <ChartCard {...props} />;
}

export function useDRepAnalyticsContent(
  response: DRepAnalyticsResponse | undefined,
  period: AnalyticsPeriod | null,
  onRetry: () => void,
  mode: DRepPopulationMode = 'compare',
  snapshot?: DRepPopulationSnapshot,
): AnalyticsContent {
  const t = useDRepTranslations();
  const directory = useTranslations('directory');
  const home = useTranslations('homeOpening');
  const format = useFormatter();
  // Read figures at the period the API served: it clamps a future end to the
  // chain epoch and answers a rejected period with its default horizon.
  const shown = response?.period ?? period;
  const last = shown?.to ?? 0;
  const scoped = mode !== 'compare';
  const retired = mode === 'retired';
  const registeredMode = mode === 'registered';
  const snapshotSeries = <T,>(
    epoch: number,
    value: T | null | undefined,
  ): DRepSeries<T & { epoch: number }> | undefined =>
    snapshot &&
    shown &&
    snapshot.chainEpoch >= shown.from &&
    snapshot.chainEpoch <= shown.to &&
    epoch >= shown.from &&
    epoch <= shown.to &&
    value !== null &&
    value !== undefined
      ? {
          source: t('cohort.snapshotSource'),
          status: shown.from === shown.to ? 'complete' : 'partial',
          onRecordFromEpoch: epoch,
          latestEpoch: epoch,
          updatedAt: snapshot.updatedAt,
          points: [{ ...value, epoch }],
        }
      : undefined;
  const powerSeries = registeredMode
    ? response?.registeredStake
    : response && {
        ...response.votingPower,
        points: response.votingPower.points.map((point) => ({
          epoch: point.epoch,
          lovelace: retired ? '0' : point.delegatedToDReps,
        })),
      };
  const addresses =
    mode === 'active' || mode === 'registered'
      ? snapshot?.populations[mode]
      : undefined;
  const addressSeries = scoped
    ? snapshotSeries(
        snapshot?.chainEpoch ?? 0,
        addresses && { count: addresses.delegatingAddresses },
      )
    : response?.delegatingAddresses;
  const concentrationSeries = retired
    ? undefined
    : registeredMode
      ? snapshotSeries(
          snapshot?.votingPowerEpoch ?? 0,
          snapshot?.votingPowerEpoch != null
            ? snapshot.populations.registered.concentration
            : undefined,
        )
      : response?.concentration;
  const retiredCounts = snapshotSeries(
    snapshot?.chainEpoch ?? 0,
    snapshot?.retired && { count: snapshot.retired.count },
  );
  const power =
    powerSeries?.status !== 'unavailable'
      ? at(powerSeries?.points, last)
      : undefined;
  const firstPower =
    powerSeries?.status !== 'unavailable' && shown
      ? at(powerSeries?.points, shown.from)
      : undefined;
  const powerDelta =
    power && firstPower && !retired
      ? Number(lovelaceToAda(power.lovelace)) -
        Number(lovelaceToAda(firstPower.lovelace))
      : undefined;
  const active =
    response?.activeDReps.status !== 'unavailable'
      ? at(response?.activeDReps.points, last)?.count
      : undefined;
  const registered =
    response?.registeredDReps.status !== 'unavailable'
      ? at(response?.registeredDReps.points, last)?.count
      : undefined;
  const concentration =
    concentrationSeries?.status !== 'unavailable'
      ? at(concentrationSeries?.points, last)?.top10
      : undefined;
  const turnoutSeries = retired
    ? undefined
    : registeredMode
      ? response?.registeredTurnout
      : response?.turnout;
  const latestTurnout =
    turnoutSeries?.status !== 'unavailable'
      ? at(turnoutSeries?.rollingAverage, last)
      : undefined;
  const turnout = latestTurnout?.percentage;
  const noRecentActions = latestTurnout?.actionCount === 0;
  const previous =
    noRecentActions && turnout == null
      ? turnoutSeries?.rollingAverage.findLast(
          (point) =>
            point.epoch < last &&
            point.actionCount > 0 &&
            point.percentage !== null,
        )
      : undefined;
  const turnoutPoints = turnoutSeries?.points ?? [];
  const periodTurnout =
    turnoutSeries?.status === 'complete' &&
    turnoutPoints.length > 0 &&
    turnoutPoints.every((point) => point.percentage !== null)
      ? turnoutPoints.reduce((sum, point) => sum + (point.percentage ?? 0), 0) /
        turnoutPoints.length
      : null;
  const percent = (
    value: ChartValue | null | undefined,
    maximumFractionDigits = 0,
  ) =>
    typeof value === 'number'
      ? format.number(value / 100, {
          style: 'percent',
          maximumFractionDigits,
        })
      : '—';
  const firstEpoch = <T,>(series?: DRepSeries<T>) =>
    series?.onRecordFromEpoch ??
    analyticsCalendar[CONFIGURED_NETWORK].governanceFrom;
  const rows = <T extends { epoch: number }>(
    points: T[] | undefined,
    values: (point: T) => ChartRow['values'],
  ): ChartRow[] =>
    (points ?? []).map((point) => ({
      id: String(point.epoch),
      epoch: point.epoch,
      ended: end(point.epoch),
      values: values(point),
    }));
  const card = <T,>(
    series: DRepSeries<T> | undefined,
    props: Omit<
      ChartCardProps,
      | 'period'
      | 'view'
      | 'source'
      | 'onRecordFrom'
      | 'updatedEpoch'
      | 'onRetry'
      | 'definitionsHref'
    >,
    Chart = ChartCard,
    disabledMessage?: string,
  ) => ({
    id: '',
    title: props.title,
    unit: props.unitDescription,
    source: series?.source ?? '',
    firstEpoch: firstEpoch(series),
    render: ({
      view,
      period: selection,
      lastUpdatedEpoch,
    }: {
      view: 'chart' | 'table';
      period: AnalyticsPeriod;
      lastUpdatedEpoch?: number;
    }) =>
      disabledMessage ? (
        <div className="p-space-5 rounded-medium border">
          <h3 className="type-title-sm text-text-primary">{props.title}</h3>
          <p className="type-body-small text-text-secondary mt-space-2">
            {disabledMessage}
          </p>
        </div>
      ) : (
        <>
          <Chart
            {...props}
            period={selection}
            view={view}
            source={series?.source ?? '—'}
            onRecordFrom={firstEpoch(series)}
            recordStartKnown={typeof series?.onRecordFromEpoch === 'number'}
            updatedEpoch={series?.latestEpoch ?? null}
            definitionsHref="#analytics-definitions"
            onRetry={onRetry}
            status={series?.status === 'unavailable' ? 'error' : 'ready'}
            stale={
              (typeof series?.latestEpoch === 'number' &&
                series.latestEpoch < selection.to) ||
              (lastUpdatedEpoch !== undefined &&
                lastUpdatedEpoch < selection.to)
            }
          />
          {series?.status === 'partial' ? (
            <p className="type-caption text-text-secondary mt-space-2">
              {t('partial')}
            </p>
          ) : null}
          {series && series.onRecordFromEpoch === null ? (
            <p className="type-caption text-text-secondary mt-space-2">
              {t('unknownCoverage')}
            </p>
          ) : null}
        </>
      ),
  });
  const powerRows = rows(powerSeries?.points, (point) => ({
    delegated: lovelaceToAda(point.lovelace),
  }));
  const countEpochs = [
    ...new Set(
      [
        ...(response?.activeDReps.points ?? []),
        ...(response?.registeredDReps.points ?? []),
        ...(retiredCounts?.points ?? []),
      ].map((point) => point.epoch),
    ),
  ].sort((a, b) => a - b);
  const countRows = countEpochs.map((epoch) => ({
    id: String(epoch),
    epoch,
    ended: end(epoch),
    values: {
      active: at(response?.activeDReps.points, epoch)?.count ?? null,
      registered: at(response?.registeredDReps.points, epoch)?.count ?? null,
      retired: at(retiredCounts?.points, epoch)?.count ?? null,
    },
  }));
  let countsStatus: 'complete' | 'partial' | 'unavailable' = 'complete';
  if (
    response?.activeDReps.status !== 'complete' ||
    response?.registeredDReps.status !== 'complete'
  )
    countsStatus = 'partial';
  if (
    response?.activeDReps.status === 'unavailable' &&
    response?.registeredDReps.status === 'unavailable'
  )
    countsStatus = 'unavailable';
  const countsSource = response
    ? {
        ...response.registeredDReps,
        source: [
          ...new Set([
            response.activeDReps.source,
            response.registeredDReps.source,
          ]),
        ].join(' · '),
        onRecordFromEpoch: Math.min(
          firstEpoch(response.activeDReps),
          firstEpoch(response.registeredDReps),
        ),
        latestEpoch: latestOf(
          response.activeDReps.latestEpoch,
          response.registeredDReps.latestEpoch,
        ),
        status: countsStatus,
      }
    : undefined;
  // One population draws its own count line; compare keeps the merged source.
  const single = mode === 'compare' ? undefined : mode;
  const historyTitle = (title: string) =>
    scoped ? title : t('activeHistoryTitle', { title });
  const powerTitle = registeredMode
    ? t('cohort.registeredPower')
    : historyTitle(home('voting'));
  const powerDefinition = registeredMode
    ? t('cohort.registeredPowerDefinition')
    : retired
      ? t('cohort.retiredPower')
      : t('scopedPowerDefinition');
  const turnoutDefinition = registeredMode
    ? t('cohort.registeredTurnoutDefinition')
    : t('turnoutDefinition');
  const addressDefinition = scoped
    ? t('cohort.addressDefinition')
    : t('addressDefinition');
  const concentrationDefinition = registeredMode
    ? t('cohort.registeredConcentrationDefinition')
    : t('concentrationDefinition');
  const seriesFor = {
    active: response?.activeDReps,
    registered: response?.registeredDReps,
    retired: retiredCounts,
  };
  const selected = single ? seriesFor[single] : countsSource;
  const paired =
    response && countsSource
      ? {
          ...countsSource,
          onRecordFromEpoch: Math.max(
            firstEpoch(response.activeDReps),
            firstEpoch(response.registeredDReps),
          ),
          latestEpoch:
            response.activeDReps.latestEpoch == null ||
            response.registeredDReps.latestEpoch == null
              ? null
              : Math.min(
                  response.activeDReps.latestEpoch,
                  response.registeredDReps.latestEpoch,
                ),
          status:
            response.activeDReps.status === 'unavailable' ||
            response.registeredDReps.status === 'unavailable'
              ? ('unavailable' as const)
              : countsStatus,
        }
      : undefined;
  const missingHistory = (series: unknown) =>
    registeredMode && !series ? t('cohort.historyUnavailable') : undefined;
  const cards = [
    {
      ...card(
        powerSeries,
        {
          title: powerTitle,
          definition: powerDefinition,
          unitDescription: t('powerUnit'),
          kind: 'line',
          unit: 'ada',
          rows: powerRows,
          series: [{ key: 'delegated', label: home('delegated') }],
          sentence: ({ rows, format }) => {
            const point = rows.at(-1);
            return t(
              registeredMode
                ? 'cohort.registeredPowerSentence'
                : 'powerSentence',
              {
                epoch: point?.epoch ?? last,
                value: format(point?.values.delegated ?? null),
              },
            );
          },
        },
        ChartCard,
        missingHistory(powerSeries),
      ),
      id: 'drep-voting-power',
    },
    {
      ...card(
        selected,
        {
          title: single ? t(single) : t('counts'),
          definition: retired ? t('cohort.retiredNote') : t('countDefinition'),
          unitDescription: t('countUnit'),
          kind: 'line',
          unit: 'count',
          rows: countRows.filter(
            (row) => !single || row.values[single] != null,
          ),
          series: [
            { key: 'active', label: t('active') },
            { key: 'registered', label: t('registered') },
            ...(retired ? [{ key: 'retired', label: t('retired') }] : []),
          ].filter((item) => !single || item.key === single),
          coverage:
            !single &&
            typeof response?.activeDReps.onRecordFromEpoch === 'number'
              ? [
                  {
                    label: t('active'),
                    epoch: response.activeDReps.onRecordFromEpoch,
                  },
                ]
              : [],
          sentence: ({ rows, format }) => {
            const point = rows.at(-1);
            if (single)
              return `${t(single)} · ${t('epoch')} ${point?.epoch ?? last}: ${format(point?.values[single] ?? null)}`;
            return t('countSentence', {
              epoch: point?.epoch ?? last,
              active: format(point?.values.active ?? null),
              registered: format(point?.values.registered ?? null),
            });
          },
        },
        ChartCard,
        retired && !selected ? t('cohort.snapshotUnavailable') : undefined,
      ),
      id: 'drep-counts',
    },
    {
      ...card(
        concentrationSeries,
        {
          title: historyTitle(t('concentration')),
          definition: concentrationDefinition,
          unitDescription: t('shareUnit'),
          kind: 'line',
          unit: 'percent',
          domain: [0, 100],
          rows: rows(concentrationSeries?.points, (p) => ({
            top10: p.top10,
            top25: p.top25,
            top50: p.top50,
            top100: p.top100,
          })),
          series: ([10, 25, 50, 100] as const).map((n) => ({
            key: `top${n}`,
            label: directory('top', { count: n }),
            derived: true,
          })),
          sentence: ({ rows, format }) => {
            const point = rows.at(-1);
            return t(
              registeredMode
                ? 'cohort.registeredConcentrationSentence'
                : 'concentrationSentence',
              {
                epoch: point?.epoch ?? last,
                value: format(point?.values.top10 ?? null),
              },
            );
          },
        },
        ChartCard,
        retired
          ? t('cohort.retiredConcentration')
          : registeredMode && !concentrationSeries
            ? t('cohort.snapshotUnavailable')
            : undefined,
      ),
      id: 'drep-concentration',
    },
    {
      ...card(
        addressSeries,
        {
          title: directory('addresses'),
          definition: addressDefinition,
          unitDescription: t(scoped ? 'cohort.addressUnit' : 'addressUnit'),
          kind: 'line',
          unit: 'count',
          rows: rows(addressSeries?.points, (p) => ({
            addresses: p.count,
          })),
          series: [{ key: 'addresses', label: directory('addresses') }],
          sentence: ({ rows, format }) => {
            const point = rows.at(-1);
            return t('addressSentence', {
              epoch: point?.epoch ?? last,
              value: format(point?.values.addresses ?? null),
            });
          },
        },
        DelegatingAddressesChart,
        scoped
          ? retired
            ? t('cohort.retiredAddressesUnavailable')
            : !addressSeries
              ? t('cohort.snapshotUnavailable')
              : undefined
          : response?.delegatingAddresses.status === 'unavailable' &&
              response.delegatingAddresses.reason ===
                'delegation_count_disabled'
            ? t('addressDisabled')
            : undefined,
      ),
      id: 'drep-addresses',
    },
    {
      ...card(paired, {
        title: t('activityRate'),
        definition: t('countDefinition'),
        unitDescription: t('activityRateUnit'),
        kind: 'line',
        unit: 'percent',
        domain: [0, 100],
        rows: countRows.map(
          ({ values: { active: a, registered: r }, ...row }) => ({
            ...row,
            values: {
              rate:
                a != null && r != null && r > 0 && a <= r
                  ? (100 * a) / r
                  : null,
            },
          }),
        ),
        series: [{ key: 'rate', label: t('activityRate'), derived: true }],
        sentence: ({ rows }) => {
          const point = rows.at(-1);
          const value = point?.values.rate;
          return `${t('epoch')} ${point?.epoch ?? last} · ${t('activityRate')}: ${percent(value, 2)}`;
        },
      }),
      id: 'drep-activity-rate',
    },
    {
      ...card(
        turnoutSeries,
        {
          title: historyTitle(t('turnout')),
          definition: turnoutDefinition,
          unitDescription: t(
            registeredMode ? 'cohort.registeredTurnoutUnit' : 'turnoutUnit',
          ),
          kind: 'marks',
          unit: 'percent',
          domain: [0, 100],
          rows: turnoutPoints.map((point) => ({
            id: point.actionId,
            label: point.actionId,
            epoch: point.closedEpoch,
            ended: end(point.closedEpoch),
            values: { turnout: point.percentage },
          })),
          series: [
            { key: 'turnout', label: directory('turnout'), derived: true },
          ],
          rollingAverage: (turnoutSeries?.rollingAverage ?? []).map(
            (point) => ({ epoch: point.epoch, value: point.percentage }),
          ),
          averageLabel: t('average'),
          tableColumns: [
            {
              key: 'action',
              header: t('action'),
              cell: (row) => (
                <Link
                  className="text-action-primary wrap-anywhere underline"
                  href={externalUrl('internalAction', row.id)}
                  aria-label={row.id}
                  title={row.id}
                >
                  {row.id.length > 24
                    ? `${row.id.slice(0, 12)}…${row.id.slice(-8)}`
                    : row.id}
                </Link>
              ),
            },
            {
              key: 'closed',
              header: t('closed'),
              cell: (row) => row.epoch,
              mono: true,
            },
            {
              key: 'turnout',
              header: directory('turnout'),
              cell: (row) => percent(row.values.turnout as number | null),
              mono: true,
              align: 'end',
            },
          ],
          sentence: ({ rows }) =>
            [
              t('turnoutActionCount', { count: rows.length }),
              periodTurnout === null
                ? t('turnoutPeriodUnavailable')
                : t('turnoutPeriodAverage', {
                    value: format.number(periodTurnout / 100, {
                      style: 'percent',
                      maximumFractionDigits: 1,
                    }),
                  }),
              noRecentActions
                ? t('turnoutRecentEmpty')
                : turnout == null
                  ? t('turnoutRecentUnavailable')
                  : t('turnoutRecentAverage', {
                      epoch: last,
                      value: percent(turnout),
                    }),
            ].join(' '),
        },
        ChartCard,
        retired ? t('cohort.retiredTurnout') : missingHistory(turnoutSeries),
      ),
      id: 'drep-turnout',
      fullWidth: true,
    },
  ];
  return {
    figures: [
      {
        label: single ? t(single) : home('active'),
        detail:
          !single &&
          typeof active === 'number' &&
          typeof registered === 'number' &&
          registered > 0
            ? t('activeShare', {
                share: percent((active / registered) * 100, 2),
              })
            : undefined,
        value: single
          ? formatCount(
              single === 'active'
                ? active
                : single === 'retired'
                  ? at(retiredCounts?.points, last)?.count
                  : registered,
              format,
            )
          : typeof active === 'number' && typeof registered === 'number'
            ? `${formatCount(active, format)} / ${formatCount(registered, format)}`
            : '—',
      },
      {
        label: powerTitle,
        detail:
          powerDelta !== undefined && shown
            ? t.rich(powerDelta >= 0 ? 'powerIncrease' : 'powerDecrease', {
                ...moneyValues({
                  value: { value: Math.abs(powerDelta), context: 'headline' },
                }),
                epoch: shown.from,
              })
            : undefined,
        value: shortAda(
          power ? Number(lovelaceToAda(power.lovelace)) : undefined,
        ),
      },
      {
        label: historyTitle(t('heldByTop10')),
        value: percent(concentration),
        detail: retired
          ? undefined
          : t(
              registeredMode
                ? 'cohort.registeredConcentrationDetail'
                : 'concentrationDetail',
            ),
      },
      {
        label: historyTitle(directory('turnout')),
        value: percent(turnout ?? previous?.percentage),
        detail: retired
          ? undefined
          : previous
            ? t('turnoutPrevious', { epoch: String(previous.epoch) })
            : noRecentActions
              ? t('turnoutRecentEmpty')
              : directory('turnoutNote', { epochs: 6 }),
      },
    ],
    charts: cards
      .filter((chart) => !retired || chart.id !== 'drep-activity-rate')
      .map((chart) =>
        !scoped && chart.id === 'drep-addresses'
          ? {
              ...chart,
              render: (selection: Parameters<typeof chart.render>[0]) => (
                <>
                  <p className="type-caption text-text-secondary mb-space-2">
                    {t('networkHistory')}
                  </p>
                  {chart.render(selection)}
                </>
              ),
            }
          : chart,
      ),
    definitions: [
      { term: t('epoch'), description: t('epochDefinition') },
      { term: powerTitle, description: powerDefinition },
      {
        term: retired ? t('retired') : t('active'),
        description: retired ? t('cohort.retiredNote') : t('countDefinition'),
      },
      {
        term: t('concentration'),
        description: retired
          ? t('cohort.retiredConcentration')
          : concentrationDefinition,
      },
      {
        term: t('delegator'),
        description: retired
          ? t('cohort.retiredAddressesUnavailable')
          : addressDefinition,
      },
      {
        term: directory('turnout'),
        description: retired ? t('cohort.retiredTurnout') : turnoutDefinition,
      },
      { term: t('average'), description: t('averageDefinition') },
    ],
  };
}
