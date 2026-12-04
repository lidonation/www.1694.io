'use client';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { useFeatureTranslations } from '@/hooks/useFeatureTranslations';
import english from '../../../messages/analytics-actions.en.json';
import { useChartTranslations } from '@/components/charts/useChartTranslations';
import { ChartCard } from '@/components/charts/ChartCard';
import { ChartDataTable } from '@/components/charts/ChartDataTable';
import type { ChartCardProps, ChartRow } from '@/components/charts/chart.types';
import { actionTypes } from '@/lib/governanceActionParams';
import { actionTypeKeys } from '@/components/governance/actionPresentation';
import { analyticsCalendar, epochBoundary } from '@/lib/analyticsEpochs';
import { CONFIGURED_NETWORK } from '@/constants/urls';
import { adaValue, lovelaceAdaValue } from '@/lib/valueFormatters';
import { seriesColors } from '@/components/charts/SeriesMark';
import type { AnalyticsContent, AnalyticsPeriod } from './analytics.types';
import type { GovernanceActionsAnalyticsResponse as Response } from './governanceActionsAnalytics.types';

type ActionType = (typeof actionTypes)[number];
const ids = [
  'submitted',
  'outcomes',
  'timing',
  'inVoting',
  'deposits',
] as const;
const units = {
  submitted: 'countUnit',
  outcomes: 'outcomeUnit',
  timing: 'timingUnit',
  inVoting: 'countUnit',
  deposits: 'adaUnit',
} as const;
const outcomes = ['enacted', 'expired', 'dropped', 'live'] as const;
const definitions = [
  'epoch',
  'action',
  'submitted',
  'ratified',
  'expired',
  'dropped',
  'live',
  'deposit',
] as const;
const calendar = analyticsCalendar[CONFIGURED_NETWORK];
const ended = (epoch: number) =>
  epochBoundary(epoch + 1, calendar).toISOString();
const row = (
  epoch: number,
  values: ChartRow['values'],
  id = String(epoch),
  label?: string,
): ChartRow => ({ id, epoch, ended: ended(epoch), values, label });

export function useGovernanceActionsContent(
  response: Response | undefined,
  onRetry: () => void,
): AnalyticsContent {
  const t = useFeatureTranslations('analyticsActions', english);
  const reference = useTranslations('governanceReference');
  const chartCopy = useChartTranslations();
  const format = useFormatter();
  const locale = useLocale();
  const name = (type: ActionType) => reference(`type.${actionTypeKeys[type]}`);
  const count = (value: number | null | undefined) =>
    value === null || value === undefined ? '—' : format.number(value);
  const actions =
    response?.actions.status === 'unavailable' ? null : response?.actions.data;
  const figures = actions?.keyFigures;
  // The service reports where each source's record starts; the network's
  // governance start is only a fallback before the first response.
  const recordFrom = (id: (typeof ids)[number]) =>
    (id === 'deposits' ? response?.depositsLocked : response?.actions)
      ?.onRecordFrom ?? calendar.governanceFrom;
  const timingDescription = (
    summary:
      NonNullable<typeof actions>['timing']['byType'][number] | undefined,
  ) => {
    if (summary && !summary.canEnact) return t('cannotEnact');
    if (!summary?.count) return t('noneEnacted');
    return t('typeTiming', {
      count: count(summary.count),
      ratification: count(summary.epochsToRatification),
      enactment: count(summary.epochsToEnactment),
    });
  };
  return {
    figures: [
      {
        label: t('submittedFigure'),
        value: count(figures?.submittedInPeriod),
        detail: figures
          ? t('since', {
              count: count(figures.submittedSince507),
              epoch: recordFrom('submitted'),
            })
          : undefined,
      },
      {
        label: t('votingFigure'),
        value: count(figures?.inVotingNow),
        detail: figures
          ? t('withdrawals', {
              count: count(figures.treasuryWithdrawalsInVotingNow),
              epoch: figures.nowEpoch,
            })
          : undefined,
      },
      {
        label: t('enactedFigure'),
        value: count(figures?.enactedInPeriod),
        detail: figures
          ? t('closed', { count: count(figures.votingClosedInPeriod) })
          : undefined,
      },
      {
        label: t('medianFigure'),
        value:
          figures?.medianEpochsToEnactment === null ||
          figures?.medianEpochsToEnactment === undefined
            ? '—'
            : t('epochValue', {
                count: count(figures.medianEpochsToEnactment),
              }),
        detail:
          figures?.medianEpochsToEnactment === null ||
          figures?.medianEpochsToEnactment === undefined
            ? undefined
            : t('daysActions', {
                days: count(
                  (figures.medianEpochsToEnactment * calendar.length) /
                    86400000,
                ),
                count: count(figures.enactedInPeriod),
              }),
      },
    ],
    definitions: definitions.map((key) => ({
      term: t(`definitions.${key}`),
      description: t(`definitions.${key}Body`),
    })),
    charts: ids.map((id) => ({
      id: `actions-${id}`,
      title: t(id),
      unit: t(units[id]),
      source:
        (id === 'deposits' ? response?.depositsLocked : response?.actions)
          ?.source.name ?? '',
      firstEpoch: recordFrom(id),
      render: ({ view, period, lastUpdatedEpoch }) => {
        const part =
          id === 'deposits' ? response?.depositsLocked : response?.actions;
        const through = Math.min(
          period.to,
          part?.source.latestEpoch ?? period.to,
          lastUpdatedEpoch ?? period.to,
          id === 'deposits' ? period.to : (actions?.throughEpoch ?? period.to),
        );
        const selected: AnalyticsPeriod = {
          ...period,
          to: Math.max(period.from, through),
        };
        const available =
          part?.status !== 'unavailable' &&
          part?.data !== null &&
          part?.data !== undefined;
        const base: Omit<
          ChartCardProps,
          'kind' | 'unit' | 'series' | 'rows' | 'sentence'
        > = {
          title: t(id),
          view,
          period,
          definition: t(`${id === 'inVoting' ? 'voting' : id}Definition`),
          definitionsHref: '#analytics-definitions',
          unitDescription: t(units[id]),
          source: part?.source.name ?? '',
          onRecordFrom: recordFrom(id),
          updatedEpoch: part?.source.latestEpoch ?? null,
          dataThroughEpoch: through,
          status: available ? 'ready' : 'error',
          onRetry,
          stale:
            available && (through < period.to || part?.status === 'partial'),
        };
        const inRange = (epoch: number) =>
          epoch >= period.from && epoch <= through;
        if (id === 'submitted') {
          const rows = (actions?.submitted ?? [])
            .filter((p) => inRange(p.epoch))
            .map((p) =>
              row(
                p.epoch,
                Object.fromEntries(
                  actionTypes.map((type) => [
                    type,
                    p.types.find((v) => v.type === type)?.count ?? null,
                  ]),
                ),
              ),
            );
          return (
            <ChartCard
              {...base}
              kind="bars"
              layout="rows"
              unit="count"
              series={actionTypes.map((type) => ({
                key: type,
                label: name(type),
              }))}
              rows={rows}
              tableContent={
                <ChartDataTable
                  caption={t('submitted')}
                  preview={{
                    rows: 6,
                    showAllLabel: chartCopy('showAll', { count: rows.length }),
                  }}
                  minWidth={900}
                  columns={[
                    {
                      key: 'epoch',
                      header: t('definitions.epoch'),
                      cell: (r) => r.epoch,
                      mono: true,
                    },
                    ...actionTypes.map((type) => ({
                      key: type,
                      header: name(type),
                      cell: (r: ChartRow) => count(Number(r.values[type])),
                    })),
                  ]}
                  rows={rows.toReversed()}
                  rowKey={(r) => r.id}
                />
              }
              sentence={() =>
                t('submittedSentence', {
                  count: count(
                    rows.reduce(
                      (sum, r) =>
                        sum +
                        actionTypes.reduce(
                          (n, type) => n + Number(r.values[type] ?? 0),
                          0,
                        ),
                      0,
                    ),
                  ),
                  from: period.from,
                  to: through,
                })
              }
            />
          );
        }
        if (id === 'outcomes') {
          const rows = actionTypes
            .map((type) => actions?.outcomes.find((r) => r.type === type))
            .filter((r) => !!r);
          const totals = Object.fromEntries(
            outcomes.map((key) => [
              key,
              rows.reduce((sum, r) => sum + r[key], 0),
            ]),
          );
          return (
            <ChartCard
              {...base}
              kind="bars"
              unit="count"
              series={outcomes.map((key) => ({ key, label: t(key) }))}
              rows={rows.length ? [row(selected.to, totals)] : []}
              chartContent={
                <div className="space-y-5">
                  {rows.map((r) => (
                    <div key={r.type} data-outcome-type={r.type}>
                      <h4 className="type-label">{name(r.type)}</h4>
                      {r.submitted > 0 ? (
                        <>
                          <div
                            aria-hidden="true"
                            className="mt-2 flex h-3 overflow-hidden rounded"
                          >
                            {outcomes.map((key, i) => (
                              <span
                                key={key}
                                style={{
                                  width: `${(r[key] / r.submitted) * 100}%`,
                                  background: seriesColors[i],
                                }}
                              />
                            ))}
                          </div>
                          <p className="type-body-small mt-2">
                            {t(
                              'outcomeFigures',
                              Object.fromEntries(
                                outcomes.map((key) => [key, count(r[key])]),
                              ),
                            )}
                          </p>
                        </>
                      ) : (
                        <p className="type-body-small mt-2">
                          {t('noneSubmitted')}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              }
              tableContent={
                <ChartDataTable
                  caption={t('outcomes')}
                  columns={[
                    {
                      key: 'type',
                      header: t('columnType'),
                      cell: (r) => name(r.type),
                    },
                    {
                      key: 'total',
                      header: t('columnTotal'),
                      cell: (r) => count(r.submitted),
                    },
                    ...outcomes.map((key) => ({
                      key,
                      header: t(key),
                      cell: (
                        r: NonNullable<typeof actions>['outcomes'][number],
                      ) => count(r[key]),
                    })),
                  ]}
                  rows={rows}
                  rowKey={(r) => r.type}
                />
              }
              sentence={() => t('outcomesSentence', { epoch: through })}
            />
          );
        }
        if (id === 'timing') {
          const timings = (actions?.timing.actions ?? []).filter((p) =>
            inRange(p.enactedEpoch),
          );
          // An action enacted at the start of the period can have been ratified before it.
          const timingPeriod = {
            from: Math.min(period.from, ...timings.map((p) => p.ratifiedEpoch)),
            to: period.to,
          };
          const rows = timings.map((p) =>
            row(
              p.ratifiedEpoch,
              { ratification: p.epochsToRatification },
              p.actionId,
              `${name(p.type)} · ${p.actionId}`,
            ),
          );
          const median = actions?.timing.overall.epochsToRatification;
          return (
            <ChartCard
              {...base}
              period={timingPeriod}
              kind="marks"
              unit="epochs"
              series={[{ key: 'ratification', label: t('toRatification') }]}
              rows={rows}
              referenceValue={median ?? undefined}
              referenceLabel={t('medianRatification', { count: count(median) })}
              tableContent={
                <ChartDataTable
                  caption={t('timing')}
                  preview={{
                    rows: 6,
                    showAllLabel: chartCopy('showAllItems', {
                      count: timings.length,
                    }),
                  }}
                  minWidth={720}
                  columns={[
                    {
                      key: 'action',
                      header: t('action'),
                      cell: (r) => r.actionId,
                    },
                    {
                      key: 'type',
                      header: t('columnType'),
                      cell: (r) => name(r.type),
                    },
                    {
                      key: 'ratified',
                      header: t('ratified'),
                      cell: (r) => r.ratifiedEpoch,
                      mono: true,
                    },
                    {
                      key: 'enacted',
                      header: t('enactedEpoch'),
                      cell: (r) => r.enactedEpoch,
                      mono: true,
                    },
                    {
                      key: 'ratification',
                      header: t('toRatification'),
                      cell: (r) => count(r.epochsToRatification),
                    },
                    {
                      key: 'enactment',
                      header: t('toEnactment'),
                      cell: (r) => count(r.epochsToEnactment),
                    },
                  ]}
                  rows={timings}
                  rowKey={(r) => r.actionId}
                />
              }
              sentence={() => {
                if (!timings.length) return t('noneEnacted');
                const key = timings.every(
                  (p) => p.enactedEpoch === p.ratifiedEpoch + 1,
                )
                  ? 'consecutive'
                  : 'mixedTiming';
                return t(key);
              }}
            >
              {available ? (
                <ul className="border-border-subtle mt-4 divide-y">
                  {actionTypes.map((type) => {
                    const summary = actions?.timing.byType.find(
                      (r) => r.type === type,
                    );
                    return (
                      <li key={type} className="border-border-subtle py-3">
                        <h4 className="type-label">{name(type)}</h4>
                        <p className="type-body-small mt-1">
                          {timingDescription(summary)}
                        </p>
                      </li>
                    );
                  })}
                </ul>
              ) : null}
            </ChartCard>
          );
        }
        if (id === 'inVoting') {
          const rows = (actions?.inVoting ?? [])
            .filter((p) => inRange(p.epoch))
            .map((p) => row(p.epoch, { count: p.count }));
          return (
            <ChartCard
              {...base}
              kind="bands"
              unit="count"
              series={[{ key: 'count', label: t('inVoting') }]}
              rows={rows}
              sentence={() =>
                rows.length
                  ? t('votingSentence', {
                      count: count(Number(rows.at(-1)!.values.count)),
                      epoch: rows.at(-1)!.epoch,
                    })
                  : chartCopy('empty')
              }
            />
          );
        }
        const points = available ? (response?.depositsLocked.data ?? []) : [];
        const rows = points
          .filter((p) => inRange(p.epoch))
          .map((p) => row(p.epoch, { amount: lovelaceAdaValue(p.amount) }));
        const latest = points.filter((p) => inRange(p.epoch)).at(-1);
        return (
          <ChartCard
            {...base}
            kind="bands"
            unit="ada"
            series={[{ key: 'amount', label: t('deposits') }]}
            rows={rows}
            sentence={() =>
              latest
                ? t('depositSentence', {
                    amount: adaValue(
                      lovelaceAdaValue(latest.amount),
                      locale,
                      'full',
                      'signing',
                    ),
                    epoch: latest.epoch,
                  })
                : chartCopy('empty')
            }
          />
        );
      },
    })),
  };
}
