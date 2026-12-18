import { beforeEach, expect, test, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import {
  renderUi,
  expectNoAxeViolations,
  expectUniqueRegionNames,
} from './ui/helpers';
import { DelegationAnalyticsView } from '@/components/analytics/DelegationAnalytics';
import { delegationAnalyticsResponse } from '@/components/analytics/delegationAnalytics.types';
import fixture from '../../../cypress/fixtures/delegation-analytics.json';
vi.mock('next/navigation', async (original) => ({
  ...(await original<typeof import('next/navigation')>()),
  usePathname: () => '/en/analytics/delegation',
  useParams: () => ({ locale: 'en' }),
  useSearchParams: () => new URLSearchParams(window.location.search),
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock('@/constants/urls', async (original) => ({
  ...(await original<typeof import('@/constants/urls')>()),
  CONFIGURED_NETWORK: 'mainnet',
}));
const response = () => {
  const r = delegationAnalyticsResponse.parse(structuredClone(fixture));
  for (const s of [r.stakedAda, r.changes, r.delegators, r.sizes])
    s.updatedAt = new Date().toISOString();
  return r;
};
function page(r = response()) {
  return renderUi(
    <DelegationAnalyticsView
      response={r}
      loading={false}
      error={false}
      refreshing={false}
      onRetry={vi.fn()}
    />,
  );
}
beforeEach(() =>
  window.history.replaceState(
    null,
    '',
    '/en/analytics/delegation?from=599&to=671',
  ),
);
test('five cards, four response figures, source lines and accessible charts', async () => {
  const { container } = page();
  expect(container.querySelectorAll('[data-chart-card]')).toHaveLength(5);
  for (const card of container.querySelectorAll('[data-chart-card]'))
    expect(card.textContent).toContain('Source: Local governance snapshots');
  const figures = container.querySelector('#analytics-figures')!.parentElement!;
  expect(figures.textContent).toContain('50.0%');
  expect(figures.textContent).toContain('172');
  expect(figures.textContent).toContain('219');
  expect(figures.textContent).toContain('5.8%');
  expect(
    container.querySelectorAll('#delegation-changes [data-chart-svg]'),
  ).toHaveLength(2);
  expect(container.querySelectorAll('[data-size-band]')).toHaveLength(5);
  expect(container.querySelector('#delegation-sizes [data-legend]')).toBeNull();
  expect(
    container.querySelectorAll('#delegation-changes [data-legend]'),
  ).toHaveLength(2);
  expect(container.querySelector('#delegation-staked')).toHaveClass(
    'shell:[column-span:all]',
  );
  await expectNoAxeViolations(container.querySelector('#analytics-charts')!);
});
test('key figures read the newest settled epoch when the period ends at the open one', () => {
  window.history.replaceState(
    null,
    '',
    '/en/analytics/delegation?from=599&to=672',
  );
  const r = response();
  // Production shape: the period reaches the open epoch, no series has it yet.
  r.period.to = 672;
  r.chainEpoch = 672;
  r.latestSize = null;
  for (const s of [r.stakedAda, r.delegators, r.sizes]) {
    s.status = 'partial';
    s.reason = 'latest_epoch_not_settled';
  }
  const { container } = page(r);
  const figures = container.querySelector('#analytics-figures')!.parentElement!;
  expect(figures.textContent).toContain('50.0%');
  expect(figures.textContent).toContain('172');
  expect(figures.textContent).toContain('72 change over the period');
  expect(figures.textContent).toContain('5.8%');
});
test('staked source down leaves other cards and key figures intact', () => {
  const r = response();
  r.stakedAda.status = 'unavailable';
  r.stakedAda.points = [];
  const { container } = page(r);
  expect(
    within(
      container.querySelector('#delegation-staked') as HTMLElement,
    ).getByText('This chart could not be loaded'),
  ).toBeInTheDocument();
  expect(
    container.querySelector('#analytics-figures')!.parentElement!.textContent,
  ).toContain('—');
  expect(container.querySelectorAll('[data-chart-svg]')).toHaveLength(4);
  expect(container.querySelectorAll('[data-size-band]')).toHaveLength(5);
});
test.each(['chart', 'table'])(
  'disabled and unsupported series do not ask for a retry in %s view',
  (view) => {
    window.history.replaceState(
      null,
      '',
      `/en/analytics/delegation?from=599&to=671&view=${view}`,
    );
    const r = response();
    const unavailable = [
      [r.stakedAda, 'gateway_stake_split_not_equivalent'],
      [r.changes, 'gateway_delegation_movements_not_reproducible'],
      [r.delegators, 'delegation_count_disabled'],
      [r.sizes, 'gateway_size_bands_not_available'],
    ] as const;
    for (const [series, reason] of unavailable) {
      series.status = 'unavailable';
      series.points = [];
      series.reason = reason;
      series.onRecordFromEpoch = null;
      series.latestEpoch = null;
      series.updatedAt = null;
    }
    r.latestSize = null;
    const { container } = page(r);
    const charts = within(
      container.querySelector('#analytics-charts')!.parentElement!,
    );
    expect(charts.getAllByText('No data for these epochs')).toHaveLength(5);
    expect(
      charts.queryByRole('button', { name: 'Try again' }),
    ).not.toBeInTheDocument();
    expect(charts.queryByText(/Figures end at epoch/)).not.toBeInTheDocument();
    expect(
      charts.queryByText('The first recorded epoch is not known.'),
    ).not.toBeInTheDocument();
  },
);
test.each([
  ['latest_epoch_not_settled', 'No data for these epochs'],
  ['gateway_delegation_stake_gap', 'This chart could not be loaded'],
])('unavailable staked ADA with %s shows %s', (reason, text) => {
  const r = response();
  Object.assign(r.stakedAda, {
    status: 'unavailable',
    points: [],
    reason,
    latestEpoch: null,
    updatedAt: null,
  });
  const card = within(
    page(r).container.querySelector('#delegation-staked') as HTMLElement,
  );
  expect(card.getByText(text)).toBeInTheDocument();
  expect(card.queryByText(/Figures end at epoch/)).not.toBeInTheDocument();
});
test('table view has two captioned change tables and response band order with short labels', () => {
  window.history.replaceState(
    null,
    '',
    '/en/analytics/delegation?from=599&to=671&view=table',
  );
  const r = response();
  r.sizeBands.reverse();
  const { container } = page(r);
  expect(container.querySelectorAll('[data-chart-svg]')).toHaveLength(0);
  const changes = container.querySelector('#delegation-changes') as HTMLElement;
  expect(
    within(changes).getByText('By number of addresses'),
  ).toBeInTheDocument();
  expect(within(changes).getByText('By ada')).toBeInTheDocument();
  expect(changes.querySelectorAll('[data-chart-data-table]')).toHaveLength(2);
  const sizes = container.querySelector('#delegation-sizes')!;
  expect(sizes.textContent!.indexOf('1M and more')).toBeLessThan(
    sizes.textContent!.indexOf('Under 500'),
  );
  expect(
    sizes.querySelector('[data-chart-data-table]')!.textContent,
  ).not.toContain('₳ 500');
});
test('missing latest snapshots never masquerade as latest key figures', () => {
  const r = response();
  r.stakedAda.points.pop();
  r.delegators.points.pop();
  r.latestSize = null;
  const { container } = page(r);
  expect(
    container
      .querySelector('#analytics-figures')!
      .parentElement!.textContent!.match(/—/g)!.length,
  ).toBeGreaterThanOrEqual(3);
});
test('later history, unknown coverage and partial sources are stated', () => {
  const r = response();
  r.delegators.onRecordFromEpoch = 650;
  r.delegators.points = r.delegators.points.filter((p) => p.epoch >= 650);
  r.sizes.status = 'partial';
  r.sizes.onRecordFromEpoch = null;
  page(r);
  expect(
    screen.getAllByText(/Not on record before epoch 650/).length,
  ).toBeGreaterThan(0);
  expect(screen.getAllByText(/Some epochs are missing/).length).toBeGreaterThan(
    0,
  );
});

test('loading, total failure and stale response remain explicit', () => {
  const first = renderUi(
    <DelegationAnalyticsView
      loading
      error={false}
      refreshing={false}
      onRetry={vi.fn()}
    />,
  );
  expect(
    first.container.querySelectorAll('[aria-busy="true"]').length,
  ).toBeGreaterThan(0);
  first.unmount();
  const failed = renderUi(
    <DelegationAnalyticsView
      loading={false}
      error
      refreshing={false}
      onRetry={vi.fn()}
    />,
  );
  expect(failed.container.querySelectorAll('[data-chart-card]')).toHaveLength(
    0,
  );
  expect(
    screen.getAllByRole('button', { name: /Try again/i }).length,
  ).toBeGreaterThan(0);
  failed.unmount();
  const r = response();
  for (const s of [r.stakedAda, r.changes, r.delegators, r.sizes])
    s.updatedAt = '2025-01-01T00:00:00Z';
  const stale = page(r);
  expect(stale.container.textContent).toContain('Data may be stale');
  expect(
    stale.container.querySelector('#delegation-staked')!.textContent,
  ).toContain('Figures end at epoch 671');
});

test.each(['chart', 'table'])(
  'partial movement categories preserve known data in %s view',
  (view) => {
    window.history.replaceState(
      null,
      '',
      `/en/analytics/delegation?from=599&to=671&view=${view}`,
    );
    const r = response();
    r.changes.status = 'partial';
    for (const p of r.changes.points) p.first.addresses = null;
    const { container } = page(r);
    const card = container.querySelector('#delegation-changes')!;
    expect(
      card.querySelectorAll(
        view === 'chart' ? '[data-chart-svg]' : '[data-chart-data-table]',
      ),
    ).toHaveLength(2);
  },
);

test('known movement ada survives when all address counts are unknown', () => {
  const r = response();
  r.changes.status = 'partial';
  for (const p of r.changes.points)
    for (const key of ['first', 'changed', 'removed'] as const)
      p[key].addresses = null;
  const { container } = page(r);
  expect(
    container.querySelectorAll('#delegation-changes [data-chart-svg]'),
  ).toHaveLength(1);
  expect(container.querySelector('#delegation-changes')!.textContent).toContain(
    'By number of addresses',
  );
});

test('movement tables preserve all six ada decimals and the epoch end date', () => {
  window.history.replaceState(
    null,
    '',
    '/en/analytics/delegation?from=599&to=671&view=table',
  );
  const r = response();
  r.changes.points.at(-1)!.changed.lovelace = '45000000000123456';
  const { container } = page(r);
  const tables = container.querySelectorAll(
    '#delegation-changes [data-chart-data-table]',
  );
  expect(tables[1].textContent!.replace(/\s/g, ' ')).toContain(
    '₳ 45,000,000,000.123456',
  );
  for (const table of tables) {
    expect(table.textContent).toContain('Ended');
    expect(table.textContent).toContain('December 5, 2026');
  }
});

test('staked sentence describes the last plotted epoch, not the missing final snapshot', () => {
  const r = response();
  r.stakedAda.status = 'partial';
  r.stakedAda.latestEpoch = 670;
  r.stakedAda.points.pop();
  r.stakedAda.points.at(-1)!.delegatedToDReps = '4000000000000000';
  r.stakedAda.points.at(-1)!.noGovernanceDelegation = '4000000000000000';
  const { container } = page(r);
  expect(container.querySelector('#delegation-staked')!.textContent).toContain(
    'At epoch 670, 60.0%',
  );
  const figures = container.querySelector('#analytics-figures')!.parentElement!;
  expect(figures.querySelector('dd')!.textContent).toBe('—');
});

test('all unknown movement values stay empty instead of becoming zero', () => {
  const r = response();
  for (const p of r.changes.points)
    for (const key of ['first', 'changed', 'removed'] as const)
      p[key] = { addresses: null, lovelace: null };
  const { container } = page(r);
  expect(
    container.querySelectorAll('#delegation-changes [data-chart-svg]'),
  ).toHaveLength(0);
  expect(container.querySelector('#delegation-changes')!.textContent).toContain(
    'No data',
  );
});

test('known zero movements remain available beside unknown categories', () => {
  const r = response();
  for (const p of r.changes.points) {
    p.first = { addresses: 0, lovelace: '0' };
    p.changed = { addresses: null, lovelace: null };
    p.removed = { addresses: null, lovelace: null };
  }
  const { container } = page(r);
  expect(
    container.querySelectorAll('#delegation-changes [data-chart-svg]'),
  ).toHaveLength(2);
});
test('table view keeps every chart and table region name unique', () => {
  window.history.replaceState(
    null,
    '',
    '/en/analytics/delegation?from=599&to=671&view=table',
  );
  expectUniqueRegionNames(page().container);
});
