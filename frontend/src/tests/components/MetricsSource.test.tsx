import { screen } from '@testing-library/react';
import { expect, test } from 'vitest';
import { MetricsSource } from '@/components/metrics/GovernanceFigures';
import { expectNoAxeViolations, renderUi } from './ui/helpers';

const now = Date.parse('2026-12-12T12:00:00Z');
const metrics = { updatedAt: '2026-12-12T11:59:00Z', epoch: 1509 };

test('puts a stale source line on an opaque warning bar', async () => {
  const { container } = renderUi(
    <MetricsSource metrics={metrics} stale now={now} />,
  );
  const bar = container.querySelector('[data-stale]');
  expect(bar).not.toBeNull();
  expect(bar?.className).toContain('bg-status-warning-bg');
  expect(bar).toHaveTextContent('Source:');
  expect(bar).toHaveTextContent('Data may be stale');
  await expectNoAxeViolations(container);
});

test('leaves a current source line plain', () => {
  const { container } = renderUi(<MetricsSource metrics={metrics} now={now} />);
  expect(container.querySelector('[data-stale]')).toBeNull();
  expect(container).toHaveTextContent('Source:');
  expect(screen.queryByText('Data may be stale')).toBeNull();
});
