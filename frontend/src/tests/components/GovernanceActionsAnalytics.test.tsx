import { beforeEach, expect, test, vi } from 'vitest';
import { fireEvent, screen, within } from '@testing-library/react';
import {
  renderUi,
  expectNoAxeViolations,
  expectUniqueRegionNames,
} from './ui/helpers';
import { GovernanceActionsAnalyticsView } from '@/components/analytics/GovernanceActionsAnalytics';
import { governanceActionsAnalyticsResponse } from '@/components/analytics/governanceActionsAnalytics.types';
import fixture from '../../../cypress/fixtures/governance-actions-analytics.json';
vi.mock('next/navigation', async (original) => ({
  ...(await original<typeof import('next/navigation')>()),
  usePathname: () => '/en/analytics/governance-actions',
  useParams: () => ({ locale: 'en' }),
  useSearchParams: () => new URLSearchParams(window.location.search),
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock('@/constants/urls', async (original) => ({
  ...(await original<typeof import('@/constants/urls')>()),
  CONFIGURED_NETWORK: 'mainnet',
}));
const response = () => {
  const f = governanceActionsAnalyticsResponse.parse(structuredClone(fixture));
  f.actions.source.readAt = new Date().toISOString();
  f.depositsLocked.source.readAt = new Date().toISOString();
  return f;
};
function page(data = response(), error = false) {
  return renderUi(
    <GovernanceActionsAnalyticsView
      response={data}
      loading={false}
      error={error}
      refreshing={false}
      onRetry={vi.fn()}
    />,
  );
}
beforeEach(() =>
  window.history.replaceState(
    null,
    '',
    '/en/analytics/governance-actions?from=599&to=671',
  ),
);
test('five cards, four served figures and existing type labels are readable and accessible', async () => {
  const { container } = page();
  expect(container.querySelectorAll('[data-chart-card]')).toHaveLength(5);
  const figures = screen.getByRole('region', { name: 'Key figures' });
  for (const value of ['6', '164 since epoch 507', '2', '3', '8 epochs'])
    expect(within(figures).getByText(value)).toBeInTheDocument();
  expect(container.querySelectorAll('[data-row-series]')).toHaveLength(7);
  expect(container.querySelectorAll('[data-band]')).toHaveLength(2);
  const outcomes = container.querySelector('#actions-outcomes') as HTMLElement;
  expect(within(outcomes).getAllByText('None submitted')).toHaveLength(4);
  const timing = container.querySelector('#actions-timing') as HTMLElement;
  expect(within(timing).getByText('Cannot be enacted')).toBeInTheDocument();
  expect(
    within(timing).getAllByText('None enacted in the period'),
  ).toHaveLength(4);
  expect(within(timing).getByText(/Every action enacted/)).toBeInTheDocument();
  const medianLine = timing.querySelector('[data-average]');
  expect(medianLine).toBeInTheDocument();
  const plot = screen.getByRole('group', {
    name: 'Actions submitted, by type',
  });
  fireEvent.keyDown(plot, { key: 'Home' });
  fireEvent.keyDown(plot, { key: 'ArrowRight' });
  const live = within(
    container.querySelector('#actions-submitted') as HTMLElement,
  ).getByTestId('chart-live');
  expect(live).toHaveTextContent('Treasury withdrawal: 1');
  expect(live).toHaveTextContent('Parameter change: 1');
  expect(live).not.toHaveTextContent('Info action');
  await expectNoAxeViolations(container.querySelector('#analytics-charts')!);
});
test('outcomes table has seven type rows, total column and additive served counts', () => {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
    width: 1000,
  } as DOMRect);
  window.history.replaceState(
    null,
    '',
    '/en/analytics/governance-actions?from=599&to=671&view=table',
  );
  const { container } = page();
  const table = within(
    container.querySelector('#actions-outcomes') as HTMLElement,
  ).getByRole('table');
  expect(within(table).getAllByRole('row')).toHaveLength(8);
  expect(
    within(table).getByRole('columnheader', { name: 'Total submitted' }),
  ).toBeInTheDocument();
  for (const r of fixture.actions.data.outcomes)
    expect(r.enacted + r.expired + r.dropped + r.live).toBe(r.submitted);
  expect(container.querySelector('[data-legend]')).not.toBeInTheDocument();
  vi.restoreAllMocks();
});
test('a deposit failure affects only its card; other figures and cards remain available', () => {
  const f = response();
  f.depositsLocked.status = 'unavailable';
  f.depositsLocked.data = null;
  const { container } = page(f);
  expect(
    within(
      container.querySelector('#actions-deposits') as HTMLElement,
    ).getByText('This chart could not be loaded'),
  ).toBeInTheDocument();
  expect(container.querySelectorAll('[data-chart-svg]')).toHaveLength(3);
  expect(screen.getByText('164 since epoch 507')).toBeInTheDocument();
});
test('stale rows stop at their own source epoch and outcomes name that epoch', () => {
  const f = response();
  f.actions.source.latestEpoch = 608;
  f.actions.data.throughEpoch = 608;
  f.actions.source.readAt = '2020-01-01T00:00:00Z';
  const { container } = page(f, true);
  expect(
    within(
      container.querySelector('#actions-outcomes') as HTMLElement,
    ).getByText(/Outcomes as at epoch 608/),
  ).toBeInTheDocument();
  const submitted = container.querySelector(
    '#actions-submitted',
  ) as HTMLElement;
  fireEvent.keyDown(within(submitted).getByRole('group'), { key: 'End' });
  expect(within(submitted).getByTestId('chart-live')).toHaveTextContent(
    'Epoch 608',
  );
  expect(submitted.textContent).toContain('Figures end at epoch 608');
  expect(container.querySelector('#actions-timing')!.textContent).toContain(
    'Figures end at epoch 608',
  );
});
test('the one-epoch assertion disappears when the actual timing changes', () => {
  const f = response();
  f.actions.data.timing.actions[0].enactedEpoch++;
  const { container } = page(f);
  expect(
    within(container.querySelector('#actions-timing') as HTMLElement).getByText(
      /did not always/,
    ),
  ).toBeInTheDocument();
  expect(screen.queryByText(/Every action enacted/)).not.toBeInTheDocument();
});
test('keeps an enacted action whose ratification predates the selected period and retains all marks at one epoch', () => {
  const f = response();
  f.actions.data.timing.actions[0].ratifiedEpoch = 598;
  const { container } = page(f);
  expect(
    container.querySelectorAll('#actions-timing [data-shape]'),
  ).toHaveLength(3);
});
test('error and loading use the frame; a period before 507 uses the no-record state', () => {
  const { unmount } = renderUi(
    <GovernanceActionsAnalyticsView
      loading={false}
      error
      refreshing={false}
      onRetry={vi.fn()}
    />,
  );
  expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  unmount();
  window.history.replaceState(
    null,
    '',
    '/en/analytics/governance-actions?from=500&to=506',
  );
  const f = response();
  f.period.from = 500;
  f.period.to = 506;
  f.actions.data.submitted = [];
  f.actions.data.inVoting = [];
  f.actions.data.timing.actions = [];
  page(f);
  expect(screen.getAllByText(/507/).length).toBeGreaterThan(0);
});
test('uses the served record start and enactability', () => {
  const f = response();
  f.actions.onRecordFrom = 510;
  f.actions.data.timing.byType.find((r) => r.type === 'hard-fork')!.canEnact =
    false;
  const { container } = page(f);
  const figures = screen.getByRole('region', { name: 'Key figures' });
  expect(within(figures).getByText('164 since epoch 510')).toBeInTheDocument();
  const timing = container.querySelector('#actions-timing') as HTMLElement;
  expect(within(timing).getAllByText('Cannot be enacted')).toHaveLength(2);
});
test('table view keeps every chart and table region name unique', () => {
  window.history.replaceState(
    null,
    '',
    '/en/analytics/governance-actions?from=599&to=671&view=table',
  );
  expectUniqueRegionNames(page().container);
});
