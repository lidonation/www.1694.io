import { expect, test, vi } from 'vitest';
import { fireEvent, screen } from '@testing-library/react';
import { renderUi } from './ui/helpers';
import { ChartCard } from '@/components/charts/ChartCard';
import { chartGeometry } from '@/components/charts/chartGeometry';
import type { ChartCardProps } from '@/components/charts/chart.types';

const model: ChartCardProps = {
  title: 'Turnout',
  kind: 'marks',
  unit: 'percent',
  domain: [0, 100],
  series: [{ key: 'turnout', label: 'DRep turnout', derived: true }],
  period: { from: 640, to: 642 },
  rows: [
    { id: 'action', epoch: 641, ended: '2026-01-01', values: { turnout: 40 } },
  ],
  rollingAverage: [
    { epoch: 640, value: 20 },
    { epoch: 641, value: 30 },
    { epoch: 642, value: 35 },
  ],
  averageLabel: 'Average of last 6 epochs',
  definition: 'Share that voted',
  definitionsHref: '#definitions',
  unitDescription: '%',
  source: 'Votes',
  onRecordFrom: 508,
  updatedEpoch: 642,
  onRetry: vi.fn(),
  sentence: () => 'One action closed.',
};
test('honours the fixed percentage domain rather than zooming to the largest observation', () => {
  const g = chartGeometry(model, 500);
  expect([g.min, g.max]).toEqual([0, 100]);
});
test('draws the served epoch rolling average instead of the average of visible actions', () => {
  const { container } = renderUi(<ChartCard {...model} />);
  expect(container.querySelector('[data-rolling-average]')).toBeInTheDocument();
  expect(container.querySelector('[data-average]')).not.toBeInTheDocument();
  expect(screen.getByText('Average of last 6 epochs')).toBeInTheDocument();
});
test('can supply an action-only linked table without turning average epochs into fake actions', () => {
  renderUi(
    <ChartCard
      {...model}
      view="table"
      tableColumns={[
        {
          key: 'action',
          header: 'Governance action',
          cell: (row) => <a href="#action">{row.id}</a>,
        },
        { key: 'closed', header: 'Closed', cell: (row) => row.epoch },
      ]}
    />,
  );
  expect(
    screen.getByRole('columnheader', { name: 'Governance action' }),
  ).toBeInTheDocument();
  expect(screen.getAllByRole('link', { name: 'action' })).toHaveLength(2);
  expect(
    screen.queryByRole('columnheader', { name: 'Ended' }),
  ).not.toBeInTheDocument();
});

test('a period with no newly closed action still draws the rolling average and supports reading it', () => {
  const { container } = renderUi(<ChartCard {...model} rows={[]} />);
  expect(container.querySelector('[data-rolling-average]')).toBeInTheDocument();
  expect(
    screen.queryByText('No data for these epochs'),
  ).not.toBeInTheDocument();
});

test('an average-only epoch reads through the chart catalog', () => {
  renderUi(<ChartCard {...model} />);
  fireEvent.keyDown(screen.getByRole('group', { name: model.title }), {
    key: 'Home',
  });
  expect(screen.getByTestId('chart-reading').textContent).toBe(
    'Epoch 640. Average of last 6 epochs: 20%',
  );
  expect(screen.getByTestId('chart-live').textContent).toBe(
    screen.getByTestId('chart-reading').textContent,
  );
});

test('an empty period shows no orphan average legend', () => {
  renderUi(
    <ChartCard
      {...model}
      rows={[]}
      rollingAverage={[{ epoch: 641, value: null }]}
    />,
  );
  expect(screen.getByText('No data for these epochs')).toBeInTheDocument();
  expect(
    screen.queryByText('Average of last 6 epochs'),
  ).not.toBeInTheDocument();
});
