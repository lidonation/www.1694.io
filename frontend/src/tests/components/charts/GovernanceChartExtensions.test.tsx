import { expect, test, vi } from 'vitest';
import { fireEvent, screen } from '@testing-library/react';
import { ChartCard } from '@/components/charts/ChartCard';
import { ChartDataTable } from '@/components/charts/ChartDataTable';
import { chartGeometry, chartRows } from '@/components/charts/chartGeometry';
import type { ChartCardProps } from '@/components/charts/chart.types';
import { renderUi } from '../ui/helpers';
const model: ChartCardProps = {
  title: 'Submitted',
  kind: 'bars',
  layout: 'rows',
  unit: 'count',
  period: { from: 599, to: 600 },
  onRecordFrom: 507,
  updatedEpoch: 600,
  source: 'Proposals',
  definition: 'Submitted actions',
  definitionsHref: '#definitions',
  unitDescription: 'Actions',
  onRetry: vi.fn(),
  sentence: () => 'Three submitted.',
  series: Array.from({ length: 7 }, (_, i) => ({
    key: String(i),
    label: `Type ${i}`,
  })),
  rows: [
    {
      id: '599',
      epoch: 599,
      ended: '2026-01-01',
      values: { 0: 1, 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 },
    },
    {
      id: '600',
      epoch: 600,
      ended: '2026-01-06',
      values: { 0: 0, 1: 2, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 },
    },
  ],
};
test('seven independently labelled rows share one scale and reading, without widening the five-series contract', () => {
  const { container } = renderUi(
    <ChartCard {...model} beforeChart={<p>Figure above the chart</p>} />,
  );
  expect(container.querySelectorAll('[data-row-series]')).toHaveLength(7);
  expect(screen.getByText('Figure above the chart')).toBeInTheDocument();
  expect(container.querySelector('[data-scale-max]')).toHaveAttribute(
    'data-scale-max',
    '2',
  );
  expect(container.querySelectorAll('[data-row-bar]')).toHaveLength(2);
  const plot = screen.getByRole('group', { name: 'Submitted' });
  fireEvent.keyDown(plot, { key: 'Home' });
  expect(screen.getByTestId('chart-live')).toHaveTextContent('Type 0: 1');
  expect(screen.getByTestId('chart-live')).not.toHaveTextContent('Type 1');
  expect(container.querySelectorAll('[data-reading-line]')).toHaveLength(1);
  fireEvent.keyDown(plot, { key: 'End' });
  expect(screen.getByTestId('chart-live')).toHaveTextContent('Type 1: 2');
  expect(screen.getByTestId('chart-live')).not.toHaveTextContent('Type 0');
  expect(() => chartRows({ ...model, layout: undefined })).toThrow('five');
  expect(
    chartGeometry(
      {
        ...model,
        kind: 'marks',
        series: [model.series[0]],
        referenceValue: 7,
        rows: model.rows.map((row) => ({ ...row, values: { 0: 2 } })),
      },
      600,
    ).average,
  ).toBe(7);
});
test('non-epoch rows become fully labelled blocks when their card is too narrow', () => {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
    width: 375,
  } as DOMRect);
  const { container } = renderUi(
    <ChartDataTable
      caption="Outcomes"
      columns={[
        {
          key: 'type',
          header: 'Governance action type',
          cell: (r) => r.type,
        },
        { key: 'total', header: 'Total submitted', cell: (r) => r.total },
      ]}
      rows={[{ type: 'Info action', total: 0 }]}
      rowKey={(r) => r.type}
    />,
  );
  expect(container.querySelector('[data-layout="blocks"]')).toBeInTheDocument();
  expect(screen.getByText('Governance action type')).toBeInTheDocument();
  expect(screen.getByText('Total submitted')).toBeInTheDocument();
  vi.restoreAllMocks();
});

test('long epoch tables preview six rows and expose the full values on request', () => {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
    width: 1000,
  } as DOMRect);
  const rows = Array.from({ length: 73 }, (_, epoch) => ({ epoch }));
  renderUi(
    <ChartDataTable
      caption="Epoch history"
      columns={[{ key: 'epoch', header: 'Epoch', cell: (r) => r.epoch }]}
      rows={rows}
      rowKey={(r) => String(r.epoch)}
      preview={{ rows: 6, showAllLabel: 'Show all 73 epochs' }}
    />,
  );
  const scrollRegion = screen.getByRole('region', { name: 'Epoch history' });
  expect(scrollRegion).toHaveAttribute('data-table-scroll');
  expect(scrollRegion).toHaveAttribute('tabindex', '0');
  expect(screen.getByRole('table').parentElement).toBe(scrollRegion);
  expect(screen.getAllByRole('row')).toHaveLength(7);
  fireEvent.click(screen.getByRole('button', { name: 'Show all 73 epochs' }));
  expect(screen.getAllByRole('row')).toHaveLength(74);
  expect(screen.getAllByRole('row')[7]).toHaveFocus();
  vi.restoreAllMocks();
});
test('an epoch with no counts in any row still reads as an epoch with none recorded', () => {
  renderUi(
    <ChartCard
      {...model}
      rows={model.rows.map((row) => ({
        ...row,
        values: Object.fromEntries(Object.keys(row.values).map((k) => [k, 0])),
      }))}
    />,
  );
  fireEvent.keyDown(screen.getByRole('group', { name: 'Submitted' }), {
    key: 'Home',
  });
  expect(screen.getByTestId('chart-live')).toHaveTextContent(
    /Epoch 599 · ended .*\. None recorded$/,
  );
});

test('short embedded marks keep the same epoch and percentage axes without changing default geometry', () => {
  const compact = {
    ...model,
    kind: 'marks' as const,
    layout: undefined,
    series: model.series.slice(0, 1),
    plotHeight: 160 as const,
    domain: [0, 100] as const,
  };
  const normal = chartGeometry({ ...compact, plotHeight: undefined }, 1000);
  const short = chartGeometry(compact, 1000);
  expect(normal.bottom).toBe(218);
  expect(short.bottom).toBe(122);
  expect(short.x(599)).toBe(normal.x(599));
  expect(short.x(600)).toBe(normal.x(600));
  expect(short.min).toBe(0);
  expect(short.max).toBe(100);
});
