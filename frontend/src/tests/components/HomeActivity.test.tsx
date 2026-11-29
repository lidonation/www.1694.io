import { bech32 } from 'bech32';
import { fireEvent, screen, within } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import { createAgent } from '@ui-sdk/react/agent';
import { HomeActivity } from '@/components/home/HomeActivity';
import type { ActivityItem } from '../../../types/activity';
import { renderUi, expectNoAxeViolations } from './ui/helpers';
const s = vi.hoisted(() => ({
  loading: false,
  error: false,
  fetching: false,
  items: [] as ActivityItem[],
  retry: vi.fn(),
}));
vi.mock('@/navigation', () => ({
  Link: ({ children, ...p }: React.ComponentProps<'a'>) => (
    <a {...p}>{children}</a>
  ),
}));
vi.mock('@/constants/urls', () => ({
  CONFIGURED_NETWORK: 'preview',
}));
vi.mock('@/hooks/useGetHomeActivityQuery', () => ({
  useGetHomeActivityQuery: () => ({
    data: { items: s.items },
    isLoading: s.loading,
    isError: s.error,
    isFetching: s.fetching,
    refetch: s.retry,
  }),
}));
const row = (kind: ActivityItem['kind'], extra = {}): ActivityItem => ({
  id: kind,
  kind,
  cursor: kind,
  time: '1',
  timestamp: '2026-11-27T09:00:00Z',
  epoch: 594,
  drep: { id: 'drep1alice', name: 'Ada Lovelace' },
  ...extra,
});
beforeEach(() => {
  vi.clearAllMocks();
  s.loading = s.error = s.fetching = false;
  s.items = [
    row('vote', {
      vote: 'yes',
      action: {
        id: bech32.encode(
          'gov_action',
          bech32.toWords(Buffer.from('ab'.repeat(32) + '00', 'hex')),
          120,
        ),
        title: 'Treasury withdrawal',
        type: null,
      },
    }),
    row('vote', { id: 'no', vote: 'no' }),
    row('vote', {
      id: 'abstain',
      vote: 'abstain',
      drep: { id: 'drep1nameless', name: '  ' },
    }),
    row('note', { title: 'Why I voted No' }),
    row('delegation', {
      amountAda: '1250000.123456',
      stakeAddress: 'stake1abcdefghijklmnopqrstuvwxyz',
    }),
  ];
});
test('renders mixed events and a nameless DRep, with independent links and no nested anchors', async () => {
  const { container } = renderUi(<HomeActivity />);
  for (const label of [
    'Voted Yes',
    'Voted No',
    'Abstain',
    'Note',
    'Delegation',
  ])
    expect(screen.getByText(label)).toBeVisible();
  expect(screen.getByText('“Why I voted No”')).toBeVisible();
  expect(
    screen.getByRole('img', { name: '₳\u00a01,250,000.123456' }),
  ).toBeVisible();
  expect(screen.getByText(/delegated by stake1abc…uvwxyz/)).toBeVisible();
  expect(screen.getByText('No name provided')).toBeVisible();
  expect(screen.getByText('drep1nameless')).toHaveClass('font-mono');
  const action = screen.getByRole('link', { name: /Treasury withdrawal/ });
  expect(action).toHaveAttribute('target', '_blank');
  expect(action).toHaveAttribute('rel', 'noopener noreferrer');
  expect(action).toHaveAttribute(
    'href',
    `https://preview.gov.tools/governance_actions/${bech32.encode('gov_action', bech32.toWords(Buffer.from('ab'.repeat(32) + '00', 'hex')), 120)}`,
  );
  expect(container.querySelector('a a')).toBeNull();
  const rows = screen.getAllByRole('listitem');
  for (const item of rows)
    expect(item.querySelectorAll('a.home-activity-profile')).toHaveLength(1);
  expect(
    within(rows[2]).getByRole('link', { name: /View No name provided/ }),
  ).toHaveAttribute('href', '/dreps/drep1nameless');
  expect(
    screen.getByRole('link', { name: /See all activity/ }),
  ).toHaveAttribute('href', '/cardano-governance-pulse');
  await expectNoAxeViolations(container);
});
test('loading mirrors seven rows and does not display cached data', () => {
  s.loading = true;
  const { container } = renderUi(<HomeActivity />);
  expect(screen.getByRole('status')).toHaveTextContent(
    'Loading recent activity',
  );
  expect(container.querySelectorAll('[data-activity-skeleton]')).toHaveLength(
    7,
  );
  expect(screen.queryByText('Ada Lovelace')).toBeNull();
});
test('error replaces cached rows and retries through an agent-discoverable secondary button', async () => {
  s.error = true;
  renderUi(<HomeActivity />);
  expect(screen.getByText('We could not load recent activity')).toBeVisible();
  expect(screen.queryByText('Ada Lovelace')).toBeNull();
  const agent = createAgent();
  const controls = agent
    .snapshot()
    .filter((x) => !x.offPage && x.component !== 'more');
  expect(controls.find((x) => x.label === 'Try again')).toBeDefined();
  for (const control of controls) expect(control.label).toBeTruthy();
  const result = await agent.act({
    steps: [{ ref: 'Try again', action: 'press' }],
  });
  expect(result.ok).toBe(true);
  expect(s.retry).toHaveBeenCalledOnce();
});
test('an empty response keeps an explicit State panel and Pulse link', () => {
  s.items = [];
  renderUi(<HomeActivity />);
  expect(
    screen.getByRole('heading', { name: 'No recent activity' }),
  ).toBeVisible();
  expect(screen.getByRole('link', { name: /See all activity/ })).toBeVisible();
});
test('pending retry prevents repeated clicks', () => {
  s.error = s.fetching = true;
  renderUi(<HomeActivity />);
  const retry = screen.getByRole('button', { name: 'Try again' });
  expect(retry).toBeDisabled();
  fireEvent.click(retry);
  expect(s.retry).not.toHaveBeenCalled();
});
test('a delegation without an amount names only the delegator', () => {
  s.items = [
    row('delegation', {
      amountAda: null,
      stakeAddress: 'stake1abcdefghijklmnopqrstuvwxyz',
    }),
  ];
  renderUi(<HomeActivity />);
  expect(screen.getByText('Delegated by stake1abc…uvwxyz')).toBeVisible();
  expect(screen.queryByText(/ada delegated/)).toBeNull();
});
test('a row without a DRep has no link and no link arrow', () => {
  s.items = [row('note', { title: 'Unattributed', drep: null })];
  const { container } = renderUi(<HomeActivity />);
  const item = screen.getByRole('listitem');
  expect(within(item).queryByRole('link')).toBeNull();
  expect(container.querySelector('.home-activity-arrow')).toBeNull();
});

test('an unavailable event timestamp never hides its known chain epoch', () => {
  s.items = [
    row('note', { timestamp: 'bad', epoch: 640, title: 'Missing date' }),
  ];
  const { container } = renderUi(<HomeActivity />);
  expect(container).toHaveTextContent('Epoch 640');
  expect(container).not.toHaveTextContent('Invalid Date');
  expect(container.querySelector('time')).toBeNull();
});
