import { fireEvent, render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { beforeEach, expect, test, vi } from 'vitest';
import { ActionSentiment } from '@/components/votingCenter/ActionSentiment';
import en from '../../../../messages/en.json';
const api = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock('@/services/axiosInstance', () => ({ default: api }));
const action = `${'a'.repeat(64)}#0`;
const panel = {
  epoch: 614,
  delegators: 100,
  measuredAmong: 100,
  signals: 10,
  counts: { yes: 7, no: 2, abstain: 1 },
  stakeLovelace: { yes: '7000000', no: '2000000', abstain: '1000000' },
  signalledLovelace: '10000000',
  delegatedLovelace: '100000000',
  otherRespondents: 2,
  confidence: 'medium',
  flags: { disagreement: null, closeLeadPoints: null },
  trend: [],
};
function show(role: 'drep' | 'spo' | 'committee') {
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <ActionSentiment action={action} role={role} credential="one" />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}
beforeEach(() => {
  api.get.mockResolvedValue({
    data: {
      action,
      network: {
        ...panel,
        notCounted: { walletsWithoutDrep: 2, votingBodyAnswers: 3 },
      },
      pool: { ...panel, delegatorsWithoutDrep: 4, privateNoteCount: 1 },
    },
  });
});
function visitor() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <ActionSentiment action={action} networkOnly />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

test('visitors request only public network data without credentials or pool details', async () => {
  visitor();
  expect(
    await screen.findByText('Measured among 100 wallets that may signal.'),
  ).toBeVisible();
  expect(api.get).toHaveBeenCalledWith(
    `/voting-center/actions/${encodeURIComponent(action)}/network-sentiment`,
    expect.objectContaining({ withCredentials: false }),
  );
  expect(screen.queryByText(/private note|your pool/i)).not.toBeInTheDocument();
});
const snapshot = {
  state: 'partial',
  epoch: 614,
  counts: null,
  stakeLovelace: null,
  trend: [],
};
test.each([{ counts: panel.counts }, { stakeLovelace: panel.stakeLovelace }])(
  'partial numbers never turn missing measures into zeros: %o',
  async (metric) => {
    api.get.mockResolvedValueOnce({
      data: { action, network: { ...snapshot, ...metric } },
    });
    visitor();
    const results = await screen.findByRole('region', {
      name: 'Partial sentiment',
    });
    expect(results).toHaveAttribute('data-table-scroll');
    expect(results).toHaveAttribute('tabindex', '0');
    const table = within(results).getByRole('table', {
      name: 'Partial sentiment',
    });
    expect(table.parentElement).toBe(results);
    expect(within(table).getAllByText('Unavailable')).toHaveLength(3);
    expect(within(table).queryByText('0')).toBeNull();
    expect(screen.getByText('Trend: Unavailable')).toBeVisible();
  },
);
test('public action falls back to aggregate-only data when the role comparison fails', async () => {
  api.get
    .mockRejectedValueOnce(new Error('unavailable'))
    .mockResolvedValueOnce({
      data: { action, network: { ...snapshot, counts: panel.counts } },
    });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <ActionSentiment
          role="spo"
          credential="pool"
          action={action}
          networkOnly
        />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
  expect(
    await screen.findByRole('table', { name: 'Partial sentiment' }),
  ).toBeVisible();
  expect(api.get).toHaveBeenLastCalledWith(
    `/voting-center/actions/${encodeURIComponent(action)}/network-sentiment`,
    expect.objectContaining({ withCredentials: false }),
  );
});
test.each([
  [{ walletsWithoutDrep: 1, votingBodyAnswers: 0 }, true],
  [undefined, false],
])(
  'a partial total explains answers it leaves out: %o',
  async (notCounted, shown) => {
    api.get.mockResolvedValueOnce({
      data: {
        action,
        network: { ...snapshot, counts: panel.counts, notCounted },
      },
    });
    visitor();
    await screen.findByRole('table', { name: 'Partial sentiment' });
    const line = screen.queryByText(
      'Not counted: 1 wallet not delegated to a registered DRep and 0 voting-body answers.',
    );
    if (shown) expect(line).toBeVisible();
    else expect(line).toBeNull();
  },
);
test('history alone does not invent a current tally', async () => {
  api.get.mockResolvedValueOnce({
    data: {
      action,
      network: {
        ...snapshot,
        trend: [
          { epoch: 612, counts: panel.counts },
          { epoch: 613, counts: panel.counts },
        ],
      },
    },
  });
  visitor();
  expect(await screen.findByRole('heading', { name: 'Trend' })).toBeVisible();
  expect(screen.getByText('Headcount / Stake: Unavailable')).toBeVisible();
});
test('empty partial data is not a verified survey', async () => {
  api.get.mockResolvedValueOnce({ data: { action, network: snapshot } });
  visitor();
  expect(await screen.findByText('Sentiment unavailable')).toBeVisible();
});

test('public view distinguishes no survey from a failed read', async () => {
  api.get.mockResolvedValueOnce({ data: { action, network: null } });
  visitor();
  expect(
    await screen.findByText('No survey is ready for this action yet.'),
  ).toBeVisible();
});
test('public view rejects a voter-specific comparison', async () => {
  api.get.mockResolvedValueOnce({
    data: {
      action,
      network: {
        ...panel,
        flags: { ...panel.flags, differs: { vote: 'no', headcount: 'yes' } },
        notCounted: { walletsWithoutDrep: 0, votingBodyAnswers: 0 },
      },
    },
  });
  visitor();
  expect(await screen.findByText('Sentiment unavailable')).toBeVisible();
  expect(
    screen.queryByText('You can still vote on this action.'),
  ).not.toBeInTheDocument();
});

test('labels pool and network bases separately and explains excluded wallets and private notes', async () => {
  show('spo');
  expect(
    await screen.findByText(
      'Measured among 100 delegators to your pool who may signal.',
    ),
  ).toBeInTheDocument();
  expect(
    screen.getByText('Measured among 100 wallets that may signal.'),
  ).toBeInTheDocument();
  expect(
    screen.getByText(
      '4 pool delegators are not delegated to a DRep and cannot signal.',
    ),
  ).toBeInTheDocument();
  expect(
    screen.getByText('1 private note was sent to DReps only.'),
  ).toBeInTheDocument();
  expect(
    screen.getByText(
      'Not counted: 2 wallets not delegated to a registered DRep and 3 voting-body answers.',
    ),
  ).toBeInTheDocument();
});
test.each(['committee', 'drep'] as const)(
  '%s never receives a pool panel even if an extra pool is returned',
  async (role) => {
    show(role);
    await screen.findByRole('heading', { name: 'Network sentiment' });
    expect(
      screen.queryByRole('heading', { name: 'Your pool’s delegators' }),
    ).not.toBeInTheDocument();
  },
);
test('a disabled or unavailable service is explicit, never zero sentiment', async () => {
  api.get.mockRejectedValue(new Error('disabled'));
  show('committee');
  expect(await screen.findByText('Sentiment unavailable')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Try again' })).toBeEnabled();
  expect(screen.queryByText(/Measured among/)).not.toBeInTheDocument();
});
test('an empty network response has no confidence, flags or trend, and no fabricated pool', async () => {
  api.get.mockResolvedValue({ data: { action, network: null, pool: null } });
  show('committee');
  expect(
    await screen.findByText('No survey is ready for this action yet.'),
  ).toBeInTheDocument();
  expect(screen.queryByText(/confidence/i)).not.toBeInTheDocument();
});
test('pool no-match appears only after a successful authenticated retry', async () => {
  api.get.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({
    data: { action, network: null, pool: null },
  });
  show('spo');
  expect(screen.queryByText('No survey matches this action.')).toBeNull();
  fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
  expect(
    await screen.findByText('No survey matches this action.'),
  ).toBeVisible();
  expect(
    screen.getByText('No survey is ready for this action yet.'),
  ).toBeVisible();
  expect(screen.queryByText(/Measured among/)).toBeNull();
});

test('a matching survey with zero responses is not no-match', async () => {
  const empty = { ...panel, signals: 0, counts: { yes: 0, no: 0, abstain: 0 } };
  api.get.mockResolvedValueOnce({
    data: {
      action,
      pool: { ...empty, delegatorsWithoutDrep: 0, privateNoteCount: 0 },
      network: {
        ...empty,
        notCounted: { walletsWithoutDrep: 0, votingBodyAnswers: 0 },
      },
    },
  });
  show('spo');
  expect(
    await screen.findByText(
      'Measured among 100 delegators to your pool who may signal.',
    ),
  ).toBeVisible();
  expect(screen.queryByText('No survey matches this action.')).toBeNull();
});

test.each(['committee', 'drep'] as const)(
  'no-match does not change %s copy',
  async (role) => {
    api.get.mockResolvedValueOnce({
      data: { action, network: null, pool: null },
    });
    show(role);
    expect(
      await screen.findByText('No survey is ready for this action yet.'),
    ).toBeVisible();
    expect(screen.queryByText('No survey matches this action.')).toBeNull();
  },
);

test('rejects a response for another action', async () => {
  api.get.mockResolvedValue({
    data: { action: `${'b'.repeat(64)}#0`, network: null, pool: null },
  });
  show('drep');
  expect(await screen.findByText('Sentiment unavailable')).toBeInTheDocument();
});

const poll = { txHash: 'b'.repeat(64), index: 0, source: 'platform' };
const invited = (network: unknown) => {
  api.get.mockImplementation(async (url: string) => ({
    data: url.endsWith('/survey')
      ? { action, drep: poll, stakeholder: poll, spo: null, committee: null }
      : { action, network },
  }));
  render(
    <QueryClientProvider client={new QueryClient()}>
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <ActionSentiment action={action} networkOnly invite />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
  return screen.findByRole('link', { name: 'Share your view' });
};
const none = { yes: 0, no: 0, abstain: 0 };
const network = (counts: typeof none, walletsWithoutDrep: number) => ({
  ...panel,
  counts,
  notCounted: { walletsWithoutDrep, votingBodyAnswers: 0 },
});
test.each([
  ['no published figures', null, true],
  ['no answers', network(none, 0), true],
  ['answers only from wallets without a DRep', network(none, 1), false],
  ['counted answers', network(panel.counts, 0), false],
  ['a partial count of zero', { ...snapshot, counts: none }, true],
  [
    'a partial count of zero that leaves out a wallet',
    {
      ...snapshot,
      counts: none,
      notCounted: { walletsWithoutDrep: 1, votingBodyAnswers: 0 },
    },
    false,
  ],
  [
    'unreadable counts',
    { ...snapshot, stakeLovelace: panel.stakeLovelace },
    false,
  ],
])('the invitation with %s', async (_, value, prominent) => {
  expect(await invited(value)).toHaveAttribute(
    'href',
    expect.stringContaining(`/cardano-governance-surveys/${poll.txHash}/0`),
  );
  expect(screen.queryByText('No stakeholder views yet') !== null).toBe(
    prominent,
  );
});
