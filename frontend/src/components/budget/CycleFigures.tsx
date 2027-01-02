'use client';
import { useId, useState, type ReactNode } from 'react';
import { useLocale } from 'next-intl';
import { unbrokenLongDate } from '@/lib/valueFormatters';
import { BUILDER_DAO_GROUP, type FundingGroup } from '@/lib/fundingGroups';
import {
  Collapsible,
  CollapsiblePanel,
  CollapsibleTrigger,
} from '@ui-sdk/react/collapsible';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { cycleSummaryResponseQuery } from '@/hooks/useCycleSummary';
import {
  readCycleFigures,
  type CycleFigures,
  type CycleFiguresSeed,
} from '@/services/cycleFigures.schema';
import { Button } from '@/components/ui/Button';
import { cx, outlinedControl } from '@/components/ui/classes';
import {
  ChartTableSwitch,
  useChartTable,
} from '@/components/charts/ChartTableSwitch';
import { BudgetBar, formatBudgetValue, type BudgetBarPart } from './BudgetBar';
import { FigureBySource, FigureSourceGrid } from './FigureBySource';
import type { FigureSource } from './figures.types';
import { useCycleFiguresTranslations } from './useCycleFiguresTranslations';

type Source = {
  state: 'measured' | 'reported';
  source: { name: string; url: string; readAt: string };
};
type Row = {
  key: string;
  label: string;
  parts: BudgetBarPart[];
  source: Source;
};
type Chart = {
  key: string;
  title: string;
  rows: Row[];
  amount?: boolean;
  monthly?: boolean;
  note?: ReactNode;
};
export type GroupReport = NonNullable<FundingGroup['reportedFigures']>[number];
type Context = {
  groupName: string;
  /** Names the cycle in the heading, when the page shows more than one. */
  cycleLabel?: string;
  steps?: readonly { key: string; label: string }[];
  groupReports?: readonly GroupReport[];
};
// Tallest monthly column as a percentage of the plot height, in hundredths,
// leaving room above it for the value label.
const COLUMN_PEAK_HUNDREDTHS = BigInt(6500);
const cardClass =
  'bg-surface-raised border-border-subtle rounded-medium p-space-5 gap-space-4 flex min-w-0 flex-col border';

function Sources({ rows }: { rows: Row[] }) {
  const locale = useLocale();
  const t = useCycleFiguresTranslations();
  // One line per distinct source stamp, naming the rows it covers.
  const sources = new Map<string, { source: Source; labels: string[] }>();
  for (const row of rows) {
    const key = JSON.stringify([row.source.state, row.source.source]);
    const entry = sources.get(key) ?? { source: row.source, labels: [] };
    entry.labels.push(row.label);
    sources.set(key, entry);
  }
  return (
    <div className="type-caption text-text-secondary space-y-space-2">
      {[...sources].map(
        ([
          key,
          {
            source: { source, state },
            labels,
          },
        ]) => (
          <p key={key}>
            <time dateTime={source.readAt}>
              {t('source', {
                state: t(state),
                source: `${labels.join(', ')} · ${source.name}`,
                date: unbrokenLongDate(source.readAt, locale),
              })}
            </time>
          </p>
        ),
      )}
    </div>
  );
}

function FigureChart({
  chart,
  Title = 'h3',
}: {
  chart: Chart;
  Title?: 'h3' | 'p';
}) {
  const id = useId();
  const t = useCycleFiguresTranslations();
  const locale = useLocale();
  const [table, setTable] = useChartTable();
  const format = (value: string | number) =>
    formatBudgetValue(value, locale, chart.amount);
  const maximum = chart.rows.reduce(
    (max, row) =>
      row.parts.reduce(
        (n, p) => (BigInt(p.value) > n ? BigInt(p.value) : n),
        max,
      ),
    BigInt(0),
  );
  return (
    <article
      className={cx(cardClass, '@container')}
      data-cycle-chart={chart.key}
      aria-labelledby={`${id}-title`}
    >
      <Title id={`${id}-title`} className="type-title-sm">
        {chart.title}
      </Title>
      {chart.note}
      <ChartTableSwitch
        table={table}
        description={t(table ? 'tableShown' : 'chartShown')}
        action={t(table ? 'chart' : 'table')}
        onChange={setTable}
        controls={`${id}-data`}
        label={t('viewName', {
          action: t(table ? 'chart' : 'table'),
          title: chart.title,
        })}
      />
      <div id={`${id}-data`}>
        {!table && (
          <div data-cycle-marks>
            {chart.monthly ? (
              <>
                <p className="type-caption">{t('millions')}</p>
                <ul
                  data-month-columns
                  className="gap-space-2 hidden h-64 items-end @min-[480px]:flex"
                >
                  {chart.rows.map((row) => {
                    const value = row.parts[0].value;
                    const million = new Intl.NumberFormat(locale, {
                      maximumFractionDigits: 3,
                    }).format(Number(BigInt(value)) / 1e12);
                    return (
                      <li
                        key={row.key}
                        className="gap-space-2 flex h-full min-w-0 flex-1 flex-col items-center justify-end"
                      >
                        <span className="type-caption text-center wrap-anywhere tabular-nums">
                          {t('millionValue', { value: million })}
                        </span>
                        <span
                          aria-hidden="true"
                          className="border-text-primary bg-action-primary w-full border"
                          style={{
                            height: `${maximum > 0 ? Number((BigInt(value) * COLUMN_PEAK_HUNDREDTHS) / maximum) / 100 : 0}%`,
                          }}
                        />
                        <span className="type-caption text-center wrap-anywhere">
                          {row.label}
                        </span>
                      </li>
                    );
                  })}
                </ul>
                <ul
                  data-month-rows
                  className="gap-space-3 flex flex-col @min-[480px]:hidden"
                >
                  {chart.rows.map((row) => (
                    <li
                      key={row.key}
                      className="gap-space-2 flex flex-wrap justify-between"
                    >
                      <span>{row.label}</span>
                      <span className="tabular-nums">
                        {format(row.parts[0].value)}
                      </span>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <div className="space-y-space-4">
                {chart.rows.map((row) => (
                  <div key={row.key} className="space-y-space-2">
                    <p className="type-caption-strong">{row.label}</p>
                    {row.parts.map((part) => (
                      <BudgetBar
                        key={part.key}
                        parts={[part]}
                        amount={chart.amount}
                        maximum={maximum}
                      />
                    ))}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
        <div
          className={table ? 'min-w-0' : 'sr-only'}
          data-table-scroll={table ? '' : undefined}
          role={table ? 'region' : undefined}
          aria-labelledby={table ? `${id}-title` : undefined}
          tabIndex={table ? 0 : undefined}
        >
          <table className="type-body-small w-full min-w-md table-fixed border-collapse wrap-break-word">
            <caption className="sr-only">{chart.title}</caption>
            <thead>
              <tr>
                <th scope="col" className="p-space-2 text-start">
                  {t('item')}
                </th>
                <th scope="col" className="p-space-2 text-start">
                  {t('measure')}
                </th>
                <th scope="col" className="p-space-2 text-end">
                  {t(chart.amount ? 'amount' : 'count')}
                </th>
              </tr>
            </thead>
            <tbody>
              {chart.rows.flatMap((row) =>
                row.parts.map((part) => (
                  <tr
                    key={`${row.key}/${part.key}`}
                    className="border-border-subtle border-t"
                  >
                    <th scope="row" className="p-space-2 text-start">
                      {row.label}
                    </th>
                    <td className="p-space-2">{part.label}</td>
                    <td className="p-space-2 text-end tabular-nums">
                      {format(part.value)}
                    </td>
                  </tr>
                )),
              )}
            </tbody>
          </table>
        </div>
      </div>
      <Sources rows={chart.rows} />
    </article>
  );
}

function SourceCards({
  data,
  groupName,
  groupReports = [],
}: Context & { data: CycleFiguresSeed }) {
  const t = useCycleFiguresTranslations();
  if (data.summary.group !== BUILDER_DAO_GROUP) return null;
  const metric = (summary: CycleFigures | null) =>
    summary?.bySource.find((row) => row.metric === 'distributed_ada');
  const round1 = metric(data.rounds[0] ?? null);
  const round2 = metric(data.rounds[1] ?? null);
  const first = round1?.primary;
  const second = round2?.primary;
  const bothMeasured =
    first?.state === 'measured' &&
    second?.state === 'measured' &&
    'value' in first &&
    'value' in second &&
    typeof first.value === 'string' &&
    typeof second.value === 'string';
  // Only two measured round values read on the same date make a total.
  const datesDiffer =
    bothMeasured && first.source.readAt !== second.source.readAt;
  const combined =
    bothMeasured && !datesDiffer
      ? {
          ...first,
          value: (BigInt(first.value) + BigInt(second.value)).toString(),
        }
      : undefined;
  const toReport = (report: GroupReport): FigureSource => {
    const raw =
      typeof report.value === 'number' ? Math.round(report.value * 1e6) : null;
    return {
      id: `${report.url}/${report.metric}/${report.readAt}/${report.sourceName}/${report.value}`,
      label: report.sourceName,
      readAt: report.readAt,
      value:
        raw !== null && Number.isSafeInteger(raw) && raw >= 0
          ? { kind: 'ada', lovelace: String(raw) }
          : { kind: 'quote', text: String(report.value) },
    };
  };
  return (
    <section className="space-y-space-4">
      <h3 className="type-title-sm">{t('roundSources')}</h3>
      <FigureSourceGrid>
        {(
          [
            { key: 'round1', comparison: round1, combined: false },
            { key: 'round2', comparison: round2, combined: false },
            { key: 'both', comparison: undefined, combined: true },
          ] as const
        ).map(({ key, comparison, combined: both }) => {
          const primary = both ? combined : comparison?.primary;
          const chain =
            primary &&
            primary.state === 'measured' &&
            'value' in primary &&
            typeof primary.value === 'string'
              ? {
                  id: 'chain',
                  readAt: primary.source.readAt,
                  value: { kind: 'ada' as const, lovelace: primary.value },
                }
              : undefined;
          const reports: FigureSource[] = both
            ? groupReports
                .filter(
                  (report) =>
                    ['distributed', 'projects'].includes(report.metric) &&
                    report.mark === 'reported',
                )
                .map(toReport)
            : (comparison?.reports.map(({ figure }) =>
                toReport({
                  metric: comparison.metric,
                  value: figure.value,
                  sourceName: figure.source.name,
                  url: figure.source.url,
                  readAt: figure.source.readAt,
                  mark: figure.state,
                }),
              ) ?? []);
          return (
            <article key={key} className={cardClass}>
              <h4 className="type-title-sm">{t(key)}</h4>
              {!chain && (
                <p>
                  {t(
                    both && datesDiffer
                      ? 'aggregateDateMismatch'
                      : 'sourceUnavailable',
                  )}
                </p>
              )}
              <FigureBySource
                metric={t('distributed')}
                groupName={groupName}
                chain={chain}
                groupReports
                reports={reports}
                showAgreement
              />
              {both && <p className="type-caption">{t('aggregateCoverage')}</p>}
            </article>
          );
        })}
      </FigureSourceGrid>
    </section>
  );
}

export function CycleFiguresCards({
  data,
  groupName,
  steps = [],
  groupReports,
  cycleLabel,
  selectedOnly = false,
  compareRounds: withRounds = true,
}: Context & {
  data: CycleFiguresSeed;
  selectedOnly?: boolean;
  /** The comparison covers the whole group, so a page with several cycles has it once. */
  compareRounds?: boolean;
}) {
  const t = useCycleFiguresTranslations();
  const [expanded, setExpanded] = useState(false);
  const series = data.summary.series;
  const charts: Chart[] = [];
  const part = (
    key: string,
    value: string | number,
    label: string,
    styleIndex = 0,
  ): BudgetBarPart => ({ key, value, label, styleIndex });
  // The on-chain split is already summary card 1; do not repeat it below.
  if (series.steps?.length)
    charts.push({
      key: 'steps',
      title: t('steps'),
      rows: series.steps.map((step) => {
        const label =
          steps.find((s) => s.key === step.key)?.label ??
          t('stepFallback', { step: step.key });
        return {
          key: step.key,
          label,
          source: step.count,
          parts: [part(step.key, step.count.value, label)],
        };
      }),
    });
  if (series.awardedAndDistributed?.length)
    charts.push({
      key: 'awarded',
      title: t('awarded'),
      amount: true,
      rows: series.awardedAndDistributed.map((round) => ({
        key: round.round,
        label: round.round,
        source: round.amounts,
        parts: [
          part('awarded', round.amounts.value.awarded, t('awardedLabel')),
          part(
            'distributed',
            round.amounts.value.distributed,
            t('distributed'),
            1,
          ),
        ],
      })),
    });
  if (series.withdrawalsByMonth?.value.length)
    charts.push({
      key: 'monthly',
      title: t('monthly'),
      amount: true,
      monthly: true,
      rows: series.withdrawalsByMonth.value.map((month) => ({
        key: month.month,
        label: month.month,
        source: series.withdrawalsByMonth!,
        parts: [part('amount', month.amount, t('amount'))],
      })),
    });
  if (series.returnedToTreasury)
    charts.push({
      key: 'returned',
      title: t('returned'),
      amount: true,
      note: (
        <p className="type-body-small">
          {series.returnedToTreasury.value.scanned}
        </p>
      ),
      rows: [
        {
          key: 'returned',
          label: t('returnedLabel'),
          source: series.returnedToTreasury,
          parts: [
            part(
              'returned',
              series.returnedToTreasury.value.amount,
              t('returnedLabel'),
            ),
          ],
        },
      ],
    });
  if (series.byScope?.value.length)
    charts.push({
      key: 'scope',
      title: t('scope'),
      amount: true,
      rows: series.byScope.value.map((scope) => ({
        key: scope.label,
        label: scope.label,
        source: series.byScope!,
        parts: [
          part('awarded', scope.awarded, t('awardedLabel')),
          part('returned', scope.returned, t('returnedLabel'), 1),
        ],
      })),
    });
  if (series.releases?.value.length)
    charts.push({
      key: 'releases',
      title: t('releases'),
      amount: true,
      rows: series.releases.value.map((release) => ({
        key: release.label,
        label: release.label,
        source: series.releases!,
        parts: [
          part(
            'amount',
            release.amount,
            t(release.withdrawn ? 'paid' : 'notWithdrawn'),
            release.withdrawn ? 0 : 1,
          ),
        ],
      })),
    });
  if (series.plannedSplit?.value.length)
    charts.push({
      key: 'planned',
      title: t('planned'),
      amount: true,
      note: (
        <p className="type-body-small font-bold">{t('actualUnpublished')}</p>
      ),
      rows: series.plannedSplit.value.map((scope) => ({
        key: scope.label,
        label: scope.label,
        source: series.plannedSplit!,
        parts: [part('amount', scope.amount, t('reported'), 1)],
      })),
    });
  const compareRounds =
    withRounds && !selectedOnly && data.summary.group === BUILDER_DAO_GROUP;
  if (!charts.length && !compareRounds) return null;
  const Heading = selectedOnly ? 'h3' : 'h2';
  const title = [t(selectedOnly ? 'chartsTitle' : 'title'), cycleLabel]
    .filter(Boolean)
    .join(' · ');
  return (
    <section aria-label={title} className="space-y-space-4" data-cycle-figures>
      <Heading className="type-title-md">{title}</Heading>
      <Collapsible open={expanded} onOpenChange={setExpanded}>
        <CollapsibleTrigger
          className={cx(outlinedControl, 'rounded-pill px-space-4 min-h-11')}
        >
          {t(expanded ? 'hide' : 'show')}
        </CollapsibleTrigger>
        <CollapsiblePanel keepMounted className="space-y-space-5">
          <p className="type-body-small">{t('wholeCycle')}</p>
          <div className="gap-space-5 grid grid-cols-1 lg:grid-cols-2">
            {charts.map((chart) => (
              <FigureChart
                key={chart.key}
                chart={chart}
                Title={selectedOnly ? 'p' : 'h3'}
              />
            ))}
          </div>
          {compareRounds && (
            <SourceCards
              data={data}
              groupName={groupName}
              groupReports={groupReports}
            />
          )}
        </CollapsiblePanel>
      </Collapsible>
    </section>
  );
}

export function CycleFiguresRegion({
  group,
  cycle,
  seed,
  ...context
}: Context & {
  group?: string;
  cycle?: string;
  seed?: CycleFiguresSeed;
  compareRounds?: boolean;
}) {
  const t = useCycleFiguresTranslations();
  const client = useQueryClient();
  const query = useQuery({
    queryKey: ['cycle-figures', group, cycle],
    enabled: Boolean(group && cycle),
    queryFn: () =>
      readCycleFigures(group!, cycle!, (scope, slug) =>
        client.fetchQuery(cycleSummaryResponseQuery(scope, slug)),
      ),
    initialData:
      seed && seed.summary.group === group && seed.summary.cycle === cycle
        ? seed
        : undefined,
    retry: false,
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });
  if (!group || !cycle) return null;
  if (query.isError)
    return (
      <div>
        {context.cycleLabel && (
          <p className="type-label">{context.cycleLabel}</p>
        )}
        <p>{t('failed')}</p>
        <Button variant="secondary" onClick={() => query.refetch()}>
          {t('retry')}
        </Button>
      </div>
    );
  if (!query.data) return <p aria-live="polite">{t('loading')}</p>;
  return (
    <>
      <CycleFiguresCards
        key={`${group}/${cycle}`}
        {...context}
        data={query.data}
      />
      {query.data.rounds.some((round) => round === null) && (
        <Button variant="secondary" onClick={() => query.refetch()}>
          {t('retry')}
        </Button>
      )}
    </>
  );
}
