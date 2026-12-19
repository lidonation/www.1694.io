import { screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { HomeOpenActions } from '@/components/home/HomeOpenActions';
import { renderUi, expectNoAxeViolations } from './ui/helpers';

const s = vi.hoisted(() => ({
  session: null as null | { role: string; credential: string },
  sessionLoading: false,
  list: vi.fn(),
  votes: vi.fn(),
  queue: vi.fn(),
}));
vi.mock('@/navigation', () => ({
  Link: ({ children, ...p }: React.ComponentProps<'a'>) => (
    <a {...p}>{children}</a>
  ),
}));
vi.mock('@/components/votingCenter/useVotingCenter', () => ({
  useAccountBoundSession: () => ({
    session: { data: s.session, isLoading: s.sessionLoading },
  }),
  votingCenterKey: (credential: string, ...rest: unknown[]) => [
    'voting-center',
    credential,
    ...rest,
  ],
}));
vi.mock('@/services/requests/governanceActions', () => ({
  getGovernanceActions: s.list,
  getGovernanceActionVotes: s.votes,
}));
vi.mock('@/services/requests/votingCenter', () => ({
  getDrepQueue: s.queue,
}));

const NOW = new Date('2026-12-19T12:00:00Z');
const hours = (h: number) =>
  new Date(NOW.getTime() + h * 3_600_000).toISOString();
const listRow = (id: string, title: string, h: number) => ({
  id,
  txHash: 'aa',
  certIndex: 0,
  title,
  type: 'treasury-withdrawal',
  status: 'voting',
  statusEpoch: 674,
  statusDate: null,
  expirationEpoch: 676,
  expirationDate: hours(h),
  submissionEpoch: 670,
  submissionDate: null,
  withdrawalTotalLovelace: null,
  group: null,
  cycle: null,
  isMandate: null,
});
const queueRow = (ref: string, title: string, h: number, voted: boolean) => ({
  action: `${ref.repeat(64)}#0`,
  title,
  type: 'info',
  submittedAt: null,
  expiryEpoch: 676,
  closesAt: hours(h),
  signals: { count: 0, yes: 0, no: 0, abstain: 0, lead: null, tooClose: false },
  vote: null,
  status: voted ? { kind: 'voted', vote: 'yes' } : { kind: 'open' },
});

const show = () =>
  renderUi(
    <QueryClientProvider client={new QueryClient()}>
      <HomeOpenActions />
    </QueryClientProvider>,
  );
const titles = () =>
  screen
    .getAllByRole('row')
    .slice(1)
    .map((r) => within(r).getAllByRole('cell')[0].textContent);

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, now: NOW });
  s.session = null;
  s.sessionLoading = false;
  s.list.mockResolvedValue({
    kind: 'ok',
    data: {
      data: [
        listRow('gov_action1far', 'Far', 24 * 9),
        listRow('gov_action1soon', 'Soon', 14),
        listRow('gov_action1b', 'B', 40),
        listRow('gov_action1c', 'C', 60),
        listRow('gov_action1d', 'D', 90),
        listRow('gov_action1e', 'E', 100),
      ],
    },
  });
  s.votes.mockResolvedValue({
    kind: 'ok',
    data: {
      counts: { dreps: { yes: 58, no: 22, abstain: 20, didNotVote: 3 } },
    },
  });
  s.queue.mockResolvedValue({
    drep: { id: 'drep1x', name: null, delegators: null, stakeLovelace: null },
    epoch: 674,
    actions: [
      queueRow('a', 'Voted already', 5, true),
      queueRow('b', 'Second', 50, false),
      queueRow('c', 'First', 10, false),
    ],
  });
});
afterEach(() => vi.useRealTimers());

test('public view: open actions ranked by close, five rows, live countdown, Voting Center CTA', async () => {
  const { container } = show();
  const region = await screen.findByRole('region', {
    name: 'Governance actions',
  });
  await waitFor(() => expect(screen.getAllByRole('row')).toHaveLength(6));
  expect(titles()).toEqual(['Soon', 'B', 'C', 'D', 'E']);
  expect(s.list).toHaveBeenCalledWith(
    expect.objectContaining({ status: 'voting', sort: 'ending' }),
    expect.anything(),
  );
  expect(region).not.toHaveTextContent(/expir/i);
  const first = screen.getAllByRole('row')[1];
  const clock = () =>
    first.querySelector('[data-open-action-countdown] span')?.textContent;
  expect(clock()).toMatch(/^(14:00:00|13:59:5\d)$/);
  const before = clock();
  vi.advanceTimersByTime(2000);
  await waitFor(() => expect(clock()).not.toBe(before));
  expect(clock()).toMatch(/^13:59:\d\d$/);
  expect(
    await within(first).findByText('58 yes · 22 no · 20 abstain'),
  ).toBeVisible();
  expect(
    screen.getByRole('link', { name: 'Go to the Voting Center' }),
  ).toHaveAttribute('href', '/voting-center');
  expect(
    screen.getByRole('link', { name: 'View all actions' }),
  ).toHaveAttribute(
    'href',
    '/cardano-governance-actions?status=voting&sort=ending',
  );
  expect(screen.getByRole('link', { name: 'Soon' })).toHaveAttribute(
    'href',
    '/cardano-governance-actions/gov_action1soon',
  );
  await expectNoAxeViolations(container);
});

test('an action more than five days out shows its date, not a countdown', async () => {
  s.list.mockResolvedValue({
    kind: 'ok',
    data: { data: [listRow('gov_action1far', 'Far', 24 * 9)] },
  });
  show();
  const row = (await screen.findAllByRole('row'))[1];
  expect(within(row).getByText('Dec 28')).toBeVisible();
  expect(within(row).getByText('Epoch 676')).toBeVisible();
  expect(row.querySelector('[data-open-action-countdown]')).toBeNull();
});

test('signed-in DRep sees only unvoted actions and votes at /voting-center/vote', async () => {
  s.session = { role: 'drep', credential: 'drep1x' };
  show();
  await screen.findByRole('region', { name: 'Your open votes' });
  await waitFor(() => expect(screen.getAllByRole('row')).toHaveLength(3));
  expect(titles()).toEqual(['First', 'Second']);
  expect(s.list).not.toHaveBeenCalled();
  expect(
    screen.getByRole('link', { name: 'Vote in the Voting Center' }),
  ).toHaveAttribute('href', '/voting-center/vote');
});

test('a DRep who has voted on everything is told they are up to date', async () => {
  s.session = { role: 'drep', credential: 'drep1x' };
  s.queue.mockResolvedValue({
    drep: { id: 'drep1x', name: null, delegators: null, stakeLovelace: null },
    epoch: 674,
    actions: [queueRow('a', 'Voted', 5, true)],
  });
  show();
  expect(await screen.findByText("You're up to date")).toBeVisible();
  expect(screen.queryByRole('table')).toBeNull();
});

test('a DRep whose queue fails falls back to the public list', async () => {
  s.session = { role: 'drep', credential: 'drep1x' };
  s.queue.mockRejectedValue(new Error('down'));
  show();
  expect(
    await screen.findByRole('region', { name: 'Governance actions' }),
  ).toBeVisible();
  await waitFor(() => expect(s.list).toHaveBeenCalled());
});

test('an unavailable list shows a contained error, and a failed tally only blanks its cell', async () => {
  s.list.mockResolvedValueOnce({ kind: 'unavailable' });
  const first = show();
  expect(
    await screen.findByText('We could not load governance actions'),
  ).toBeVisible();
  first.unmount();
  s.votes.mockResolvedValue({ kind: 'unavailable' });
  show();
  await waitFor(() => expect(screen.getAllByRole('row')).toHaveLength(6));
  expect(screen.queryByText(/yes ·/)).toBeNull();
});
