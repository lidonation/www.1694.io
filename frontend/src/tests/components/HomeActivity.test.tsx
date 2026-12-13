import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import postcss from 'postcss';
import { fireEvent, screen, within, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, expect, test, vi } from 'vitest';
import { createAgent } from '@ui-sdk/react/agent';
import { HomeActivity } from '@/components/home/HomeActivity';
import type { ActivityItem } from '../../../types/activity';
import { renderUi, expectNoAxeViolations } from './ui/helpers';
const s = vi.hoisted(() => ({
  loading: false,
  error: false,
  fetching: false,
  chainEpoch: 594 as number | null,
  metricsStale: false,
  metricsUnknown: false,
  items: [] as ActivityItem[],
  retry: vi.fn(),
}));
vi.mock('@/hooks/useGetMetricsQuery', () => ({
  useGetMetricsQuery: () => {
    const metrics = s.metricsUnknown
      ? undefined
      : {
          updatedAt: s.metricsStale
            ? '2020-01-01'
            : new Date(Date.now() - 60_000).toISOString(),
          epoch: s.metricsStale ? 592 : 594,
          chainEpoch: 594,
        };
    return { metrics, isMetricsError: false };
  },
}));
vi.mock('@/navigation', () => ({
  Link: ({ children, ...p }: React.ComponentProps<'a'>) => (
    <a {...p}>{children}</a>
  ),
}));
vi.mock('@/hooks/useGetHomeActivityQuery', () => ({
  useGetHomeActivityQuery: () => ({
    data: { items: s.items, chainEpoch: s.chainEpoch },
    isLoading: s.loading,
    isError: s.error,
    isFetching: s.fetching,
    refetch: s.retry,
  }),
}));
const row = (
  id: string,
  kind: ActivityItem['kind'],
  extra = {},
): ActivityItem => ({
  id,
  kind,
  cursor: id,
  time: '1',
  timestamp: '2026-11-27T09:00:00Z',
  epoch: 594,
  drep: { id: 'drep1alice', name: 'Ada Lovelace' },
  ...extra,
});
const show = () =>
  renderUi(
    <QueryClientProvider client={new QueryClient()}>
      <HomeActivity />
    </QueryClientProvider>,
  );
beforeEach(() => {
  vi.clearAllMocks();
  s.loading = s.error = s.fetching = false;
  s.chainEpoch = 594;
  s.metricsStale = false;
  s.metricsUnknown = false;
  s.retry.mockResolvedValue({});
  s.items = [
    row('v', 'vote', {
      vote: 'yes',
      action: {
        id: 'ab'.repeat(32) + '#0',
        title: 'Fund the node',
        type: 'InfoAction',
        status: 'enacted',
      },
    }),
    row('n', 'note', { title: 'My note', preview: 'First lines of my note' }),
    row('d', 'delegation', {
      amountAda: '1250000.123456',
      stakeAddress: 'stake1abcdefghijklmnopqrstuvwxyz',
      drep: { id: 'drep1nameless', name: ' ' },
    }),
    ...Array.from({ length: 4 }, (_, i) =>
      row(`old-${i}`, 'note', { epoch: 593, title: `Older ${i}` }),
    ),
  ];
});
test('seven entries reuse epoch groups and entry cards, correct headings, chain marker and API order', async () => {
  const { container } = show();
  expect(screen.getByRole('region', { name: 'Recent activity' })).toBeVisible();
  expect(
    screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent),
  ).toEqual(['Epoch 594', 'Epoch 593']);
  expect(screen.getAllByText('Current epoch')).toHaveLength(1);
  expect(container.querySelectorAll('[data-entry-id]')).toHaveLength(7);
  expect(
    Array.from(container.querySelectorAll('[data-entry-id]')).map((e) =>
      e.getAttribute('data-entry-id'),
    ),
  ).toEqual([
    'vote:v',
    'note:n',
    'delegation:d',
    'note:old-0',
    'note:old-1',
    'note:old-2',
    'note:old-3',
  ]);
  expect(screen.queryByText(/\d events/)).toBeNull();
  expect(
    screen.getByRole('heading', { level: 4, name: 'Fund the node' }),
  ).toBeVisible();
  expect(
    screen.getByRole('heading', { level: 4, name: 'My note' }),
  ).toBeVisible();
  expect(screen.getByText('Enacted')).toBeVisible();
  expect(screen.getByText('First lines of my note')).toBeVisible();
  expect(screen.queryByText('Came from')).toBeNull();
  expect(screen.queryByText('Show')).toBeNull();
  expect(screen.queryByText('Load older activity')).toBeNull();
  expect(
    screen.getByRole('link', { name: /See all activity/ }),
  ).toHaveAttribute('href', '/cardano-governance-pulse');
  expect(container.querySelector('a a')).toBeNull();
  await expectNoAxeViolations(container);
});
test('DRep names are independently linked with a full accessible name, no-name and mono ID fallback', () => {
  const { container } = show();
  expect(
    screen.getAllByRole('link', { name: 'View Ada Lovelace (drep1alice)' }),
  ).toHaveLength(6);
  const unnamed = screen.getByRole('link', {
    name: 'View No name provided (drep1nameless)',
  });
  expect(unnamed).toHaveAttribute('href', '/dreps/drep1nameless/timeline');
  expect(within(unnamed).getByText('(drep1nameless)')).toHaveClass('font-mono');
  for (const entry of container.querySelectorAll('[data-entry-id]')) {
    expect(entry.querySelectorAll('time')).toHaveLength(2);
    expect(entry.textContent).toContain('09:00 UTC');
  }
  expect(
    screen.getByRole('link', { name: /Rationale and tally: Fund the node/ }),
  ).toBeVisible();
  expect(
    screen.getByRole('link', { name: 'Read note: My note by Ada Lovelace' }),
  ).toBeVisible();
  expect(
    screen.getByRole('link', {
      name: 'Voter page: stake1abcdefghijklmnopqrstuvwxyz',
    }),
  ).toBeVisible();
});
test('unknown or stale chain epoch never marks a current group; failed refresh retains cached entries', () => {
  s.error = true;
  show();
  expect(screen.getByRole('heading', { name: 'My note' })).toBeVisible();
  expect(screen.queryByText('Current epoch')).toBeNull();
});
test('missing optional vote status, rationale and note preview leave no empty parts', () => {
  delete s.items[0].action!.status;
  delete s.items[1].preview;
  const { container } = show();
  expect(screen.queryByText('Status unknown')).toBeNull();
  expect(
    container.querySelector('[data-entry-id="note:n"] p.line-clamp-3'),
  ).toBeNull();
  expect(
    container.querySelector('[data-entry-id="vote:v"] p.line-clamp-2'),
  ).toBeNull();
});
test('loading has one epoch placeholder and three cards', () => {
  s.loading = true;
  const { container } = show();
  expect(screen.getByRole('status')).toHaveTextContent(
    'Loading recent activity',
  );
  expect(container.querySelectorAll('[data-activity-skeleton]')).toHaveLength(
    3,
  );
  expect(container.querySelectorAll('[data-epoch-skeleton]')).toHaveLength(1);
  expect(screen.queryByText('Ada Lovelace')).toBeNull();
});
test('no-cache failure retries through ui-sdk and restores section-heading focus', async () => {
  s.items = [];
  s.error = true;
  show();
  expect(screen.getByText('We could not load recent activity')).toBeVisible();
  const agent = createAgent();
  expect(agent.snapshot().find((x) => x.label === 'Try again')).toBeDefined();
  const result = await agent.act({
    steps: [{ ref: 'Try again', action: 'press' }],
  });
  expect(result.ok).toBe(true);
  expect(s.retry).toHaveBeenCalledOnce();
  await waitFor(() =>
    expect(
      screen.getByRole('heading', { name: 'Recent activity' }),
    ).toHaveFocus(),
  );
});
test('empty state and pending retry remain explicit', () => {
  s.items = [];
  const view = show();
  expect(
    screen.getByRole('heading', { name: 'No recent activity' }),
  ).toBeVisible();
  view.unmount();
  s.error = s.fetching = true;
  show();
  const retry = screen.getByRole('button', { name: 'Try again' });
  expect(retry).toBeDisabled();
  fireEvent.click(retry);
  expect(s.retry).not.toHaveBeenCalled();
});
test('unknown event epoch is not invented or lost, and an unattributed item does not link a fake DRep', () => {
  s.items = [
    row('n', 'note', { epoch: null, drep: null, title: 'Unattributed' }),
  ];
  s.chainEpoch = null;
  const { container } = show();
  expect(
    screen.getByRole('heading', { level: 3, name: 'Epoch unavailable' }),
  ).toBeVisible();
  expect(screen.queryByRole('link', { name: /View .*DRep/ })).toBeNull();
  expect(container.querySelectorAll('[data-entry-id]')).toHaveLength(1);
});

test('stale Governance Outlook suppresses current epoch on the same retained list', () => {
  s.metricsStale = true;
  show();
  expect(screen.queryByText('Current epoch')).toBeNull();
  expect(screen.getByRole('heading', { name: 'My note' })).toBeVisible();
});

test('unknown metrics provenance keeps public entries but never claims the current epoch', () => {
  s.metricsUnknown = true;
  const { container } = show();
  expect(container.querySelectorAll('[data-entry-id]')).toHaveLength(7);
  expect(screen.queryByText('Current epoch')).toBeNull();
});

test('homepage event rails share the Pulse color tokens without changing entry markup', () => {
  const { container } = show();
  const css = postcss.parse(
    readFileSync(
      resolve('src/components/timeline/activity-colors.css'),
      'utf8',
    ),
  );
  for (const [kind, token] of [
    ['vote', '--action-primary'],
    ['note', '--status-info'],
    ['delegation', '--status-success'],
  ]) {
    const entry = container.querySelector(`[data-entry-id^="${kind}:"]`)!;
    expect(entry.tagName).toBe('LI');
    let matched = false;
    css.walkRules((rule) => {
      if (!rule.selectors.some((selector) => entry.matches(selector))) return;
      rule.walkDecls('--pulse-rail', (decl) => {
        expect(decl.value).toBe(`var(${token})`);
        expect(rule.selector).toContain(`[data-pulse-kind='${kind}']`);
        matched = true;
      });
    });
    expect(matched, `${kind} has the shared Pulse rail token`).toBe(true);
    expect(entry.querySelector('[data-timeline-rail]')).not.toBeNull();
  }
});
