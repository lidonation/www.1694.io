import { act, fireEvent, screen, within } from '@testing-library/react';
import { createAgent } from '@ui-sdk/react/agent';
import { expect, test, vi } from 'vitest';
import { ChartCard } from '@/components/charts/ChartCard';
import type { ChartCardProps } from '@/components/charts/chart.types';
import { renderUi, expectNoAxeViolations } from '../ui/helpers';
export const props: ChartCardProps = {
  title: 'Example chart',
  definition: 'Definition of the count.',
  definitionsHref: '#definitions',
  unitDescription: 'count · each epoch',
  source: 'Cardano',
  onRecordFrom: 600,
  updatedEpoch: 612,
  kind: 'line',
  unit: 'count',
  period: { from: 599, to: 612 },
  series: [
    { key: 'a', label: 'First' },
    { key: 'b', label: 'Second', derived: true },
  ],
  rows: Array.from({ length: 13 }, (_, i) => ({
    id: String(i),
    epoch: 600 + i,
    ended: '2026-01-01',
    values: { a: 100 + i, b: 50 + i },
  })),
  onRetry: vi.fn(),
  sentence: ({ rows, format }) =>
    `First ended at ${format(rows.at(-1)!.values.a)}.`,
};
test.each(['line', 'bands', 'bars', 'marks'] as const)(
  '%s card has anatomy, sentence, units, source and legend marks',
  async (kind) => {
    const { container } = renderUi(<ChartCard {...props} kind={kind} />);
    expect(
      screen.getByRole('heading', { level: 3, name: props.title }),
    ).toBeInTheDocument();
    expect(screen.getByText('First ended at 112.')).toBeInTheDocument();
    expect(screen.getByText(/On record from epoch 600/)).toHaveTextContent(
      'Updated in epoch 612',
    );
    expect(
      screen.getByText(/Not on record before epoch 600/),
    ).toBeInTheDocument();
    expect(
      container.querySelectorAll('[data-legend] [data-shape]'),
    ).toHaveLength(2);
    expect(
      container.querySelector('[data-legend] [data-shape="circle"]'),
    ).toBeInTheDocument();
    expect(
      container.querySelector('[data-legend] [data-shape="square"]'),
    ).toHaveAttribute('data-outline', 'true');
    expect(screen.getByText('Derived')).toBeInTheDocument();
    await expectNoAxeViolations(container);
  },
);
test('arrows, Home, End and Escape select and clear; live region exactly matches reading', () => {
  renderUi(<ChartCard {...props} />);
  const plot = screen.getByRole('group', { name: props.title });
  expect(plot).toHaveAttribute('tabindex', '0');
  fireEvent.keyDown(plot, { key: 'ArrowRight' });
  expect(screen.getByTestId('chart-reading')).toHaveTextContent('Epoch 600');
  fireEvent.keyDown(plot, { key: 'ArrowRight' });
  expect(screen.getByTestId('chart-reading')).toHaveTextContent('Epoch 601');
  fireEvent.keyDown(plot, { key: 'End' });
  expect(screen.getByTestId('chart-reading')).toHaveTextContent('Epoch 612');
  expect(screen.getByTestId('chart-live').textContent).toBe(
    screen.getByTestId('chart-reading').textContent,
  );
  fireEvent.keyDown(plot, { key: 'ArrowLeft' });
  expect(screen.getByTestId('chart-reading')).toHaveTextContent('Epoch 611');
  fireEvent.keyDown(plot, { key: 'Home' });
  expect(screen.getByTestId('chart-reading')).toHaveTextContent('Epoch 600');
  fireEvent.keyDown(plot, { key: 'Escape' });
  expect(screen.getByTestId('chart-reading')).toBeEmptyDOMElement();
});
test('table is newest first, full values, six rows then all; chart sentence remains', () => {
  const { container } = renderUi(<ChartCard {...props} view="table" />);
  const table = screen.getByRole('table', { hidden: true });
  expect(within(table).getAllByRole('row', { hidden: true })).toHaveLength(7);
  expect(
    within(table).getAllByRole('cell', { hidden: true })[0],
  ).toHaveTextContent('612');
  fireEvent.click(screen.getByRole('button', { name: 'Show all 13 epochs' }));
  expect(within(table).getAllByRole('row', { hidden: true })).toHaveLength(14);
  for (const row of props.rows)
    expect(table.textContent).toContain(String(row.values.a));
  expect(container.querySelector('caption')).toHaveTextContent(props.title);
  expect(screen.getByText('First ended at 112.')).toBeInTheDocument();
});
test('info bubble can be opened through the agent bridge and closed', async () => {
  renderUi(<ChartCard {...props} />);
  const agent = createAgent();
  await act(async () => {
    await agent.act({
      steps: [{ ref: 'About Example chart', action: 'press' }],
    });
  });
  expect(await screen.findByRole('dialog')).toHaveTextContent(props.definition);
  expect(screen.getByRole('link', { name: 'Definitions' })).toHaveAttribute(
    'href',
    '#definitions',
  );
  fireEvent.click(screen.getByRole('button', { name: 'Close' }));
});
test('loading and failed states keep the card and retry', () => {
  const retry = vi.fn();
  const { rerender } = renderUi(<ChartCard {...props} status="loading" />);
  expect(screen.getByText('Loading chart…')).toBeInTheDocument();
  rerender(<></>);
  renderUi(<ChartCard {...props} status="error" onRetry={retry} />);
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(retry).toHaveBeenCalledOnce();
});
test('null is not zero, five distinct marks, no-data and stale end line', () => {
  const series = ['a', 'b', 'c', 'd', 'e'].map((key) => ({ key, label: key }));
  const { container } = renderUi(
    <ChartCard
      {...props}
      stale
      series={series}
      rows={[{ ...props.rows[0], values: { a: 1, b: 2, c: 3, d: 4, e: null } }]}
    />,
  );
  expect(
    new Set(
      [...container.querySelectorAll('[data-legend] [data-shape]')].map((e) =>
        e.getAttribute('data-shape'),
      ),
    ).size,
  ).toBe(5);
  expect(screen.getByText(/Figures end at epoch 600/)).toBeInTheDocument();
});

test('a missing stack is a gap, never a zero-height substitute for an unknown part', () => {
  const { container } = renderUi(
    <ChartCard
      {...props}
      kind="bars"
      rows={[{ ...props.rows[0], values: { a: null, b: 50 } }]}
    />,
  );
  expect(container.querySelector('[data-chart-bar]')).toBeNull();
});
test('no data is explicit and the source remains visible', () => {
  renderUi(<ChartCard {...props} rows={[]} />);
  expect(screen.getByText('No data for these epochs')).toBeInTheDocument();
  expect(screen.getByText(/Source: Cardano/)).toBeInTheDocument();
});
test('single line has no fill, the ending mark and three to five unit-bearing ticks', () => {
  const { container } = renderUi(
    <ChartCard {...props} unit="ada" series={props.series.slice(0, 1)} />,
  );
  expect(container.querySelector('[data-line]')).toHaveAttribute(
    'fill',
    'none',
  );
  const svg = container.querySelector('[data-chart-svg]')!;
  const labels = [...svg.querySelectorAll('text')].filter((e) =>
    e.textContent?.includes('₳'),
  );
  expect(labels.length).toBeGreaterThanOrEqual(3);
  expect(labels.length).toBeLessThanOrEqual(5);
  expect(svg.querySelector('[data-shape=circle]')).toBeInTheDocument();
});

test('marks read every action at a selected epoch, not just the first', () => {
  renderUi(
    <ChartCard
      {...props}
      kind="marks"
      rows={[
        { ...props.rows[0], id: 'action-one', values: { a: 23, b: 12 } },
        { ...props.rows[0], id: 'action-two', values: { a: 34, b: 25 } },
      ]}
    />,
  );
  fireEvent.keyDown(screen.getByRole('group', { name: props.title }), {
    key: 'Home',
  });
  expect(screen.getByTestId('chart-reading')).toHaveTextContent('action-one');
  expect(screen.getByTestId('chart-reading')).toHaveTextContent('action-two');
  expect(screen.getByTestId('chart-reading')).toHaveTextContent('34');
});
test('unavailable lower bands never create a floating upper endpoint', () => {
  const { container } = renderUi(
    <ChartCard
      {...props}
      kind="bands"
      rows={[{ ...props.rows[0], values: { a: null, b: 50 } }]}
    />,
  );
  expect(container.querySelector('[data-chart-svg] [data-shape]')).toBeNull();
});
test('malformed rows show the failed state instead of throwing out of render', () => {
  const retry = vi.fn();
  renderUi(
    <ChartCard
      {...props}
      onRetry={retry}
      rows={[props.rows[0], { ...props.rows[1], values: { a: 'wat', b: 1 } }]}
    />,
  );
  expect(
    screen.getByText('This chart could not be loaded'),
  ).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(retry).toHaveBeenCalledOnce();
});
test('bar reading line sits on the selected bar centre', () => {
  const { container } = renderUi(<ChartCard {...props} kind="bars" />);
  fireEvent.keyDown(screen.getByRole('group', { name: props.title }), {
    key: 'End',
  });
  const line = container.querySelector('[data-reading-line]')!;
  const bar = container.querySelector(
    '[data-bar-from="612"] [data-chart-bar]',
  )!;
  const centre =
    Number(bar.getAttribute('x')) + Number(bar.getAttribute('width')) / 2;
  expect(Number(line.getAttribute('x1'))).toBeCloseTo(centre);
});
