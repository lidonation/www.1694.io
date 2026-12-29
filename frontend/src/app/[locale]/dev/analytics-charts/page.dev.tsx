'use client';
import { useEffect, useRef, useState } from 'react';
import { ChartCard } from '@/components/charts/ChartCard';
import type {
  ChartCardProps,
  ChartRow,
  ChartSentenceContext,
} from '@/components/charts/chart.types';
import { Button } from '@/components/ui/Button';
import { useLocale } from 'next-intl';

const rows: ChartRow[] = Array.from({ length: 73 }, (_, index) => ({
  id: `epoch-${599 + index}`,
  epoch: 599 + index,
  ended: new Date(Date.UTC(2025, 11, 5) + index * 5 * 86400000).toISOString(),
  values: {
    a: 1400000000 + index * 1000000 + Math.sin(index / 6) * 60000000,
    b: 30000000 + index * 100000,
    c: 6000000,
    d: 4000000,
    e: 1000000,
  },
}));
const series = [
  { key: 'a', label: 'Treasury' },
  { key: 'b', label: 'Fees', derived: true },
  { key: 'c', label: 'Donations' },
  { key: 'd', label: 'Deposits' },
  { key: 'e', label: 'Other' },
];
export default function AnalyticsChartsVerification() {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    root.current?.setAttribute('data-charts-ready', 'true');
  }, []);
  const [view, setView] = useState<'chart' | 'table'>('chart');
  const [failed, setFailed] = useState(true);
  const locale = useLocale();
  // Fixture narrative for this English-only development page; real cards
  // supply their own translated sentence message.
  const sentence = ({ rows, series, format }: ChartSentenceContext) =>
    `Between epochs ${rows[0].epoch} and ${rows.at(-1)!.epoch}, ${new Intl.ListFormat(
      locale,
      { type: 'conjunction' },
    ).format(
      series.map(
        (s) =>
          `${s.label} went from ${format(rows[0].values[s.key])} to ${format(rows.at(-1)!.values[s.key])}`,
      ),
    )}.`;
  const base: ChartCardProps = {
    kind: 'line',
    title: 'Treasury balance',
    definition:
      'Ada held by the treasury at the end of each epoch. These are fixed verification figures, not chain data.',
    definitionsHref: '#definitions',
    unit: 'ada',
    unitDescription: 'ada · at the end of each epoch',
    source: 'Fixed verification data',
    period: { from: 599, to: 671 },
    onRecordFrom: 599,
    updatedEpoch: 671,
    series: series.slice(0, 1),
    rows,
    view,
    onRetry: () => setFailed(false),
    sentence,
  };
  return (
    <div
      ref={root}
      className="bg-surface-page text-text-primary space-y-space-5 p-space-4 mx-auto max-w-7xl"
    >
      <h1 className="type-title-lg">Analytics charts — fixed sample data</h1>
      <Button
        variant="secondary"
        onClick={() => setView(view === 'chart' ? 'table' : 'chart')}
      >
        {view === 'chart' ? 'Show tables' : 'Show charts'}
      </Button>
      {(['light', 'dark'] as const).map((theme) => (
        <section
          key={theme}
          data-theme={theme}
          data-chart-theme={theme}
          className="bg-surface-page text-text-primary space-y-space-4 p-space-2 md:p-space-4"
        >
          <h2 className="type-title-md">{theme}</h2>
          <ChartCard {...base} />
          <div className="gap-space-4 grid min-w-0 lg:grid-cols-2">
            <ChartCard
              {...base}
              title="Voting power"
              kind="bands"
              series={series}
            />
            <ChartCard
              {...base}
              title="Money in"
              kind="bars"
              series={series.slice(1)}
            />
            <ChartCard
              {...base}
              title="Turnout per action"
              kind="marks"
              unit="percent"
              unitDescription="% · each action"
              series={[{ key: 'a', label: 'DRep turnout', derived: true }]}
              rows={rows
                .filter((_, i) => i % 5 === 0)
                .map((r, i) => ({
                  ...r,
                  label: `Action ${i + 1}`,
                  values: { a: 35 + i * 2 },
                }))}
            />
            <ChartCard
              {...base}
              title="Partial history"
              onRecordFrom={640}
              rows={rows.filter((r) => r.epoch >= 640)}
              stale
            />
            <ChartCard {...base} title="Loading" status="loading" />
            <ChartCard
              {...base}
              title="Source unavailable"
              status={failed ? 'error' : 'ready'}
              curated
            />
            <ChartCard {...base} title="No data" rows={[]} />
          </div>
        </section>
      ))}
      <section id="definitions">
        <h2 className="type-title-md">Definitions</h2>
        <p>
          All figures on this development-only page are fixed fixtures. No API
          is called by the chart components.
        </p>
      </section>
    </div>
  );
}
