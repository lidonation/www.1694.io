import { walkBatch } from './walkBatch';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { DrepBatch } from '@/components/votingCenter/DrepBatch';
import { Ballot } from '@/components/votingCenter/Ballot';
import { BallotChoiceControls } from '@/components/votingCenter/BallotChoiceControls';
import { BallotRationaleDraft } from '@/components/votingCenter/BallotRationaleDraft';
import { ballotKey } from '@/components/votingCenter/useBallot';
import type { BallotEntry } from '@/services/requests/votingCenterBallot';
import en from '../../../../messages/en.json';

const api = vi.hoisted(() => ({
  get: vi.fn(),
  put: vi.fn(),
  post: vi.fn(),
  entries: [] as BallotEntry[],
}));
vi.mock('@/services/axiosInstance', () => ({ default: api }));
vi.mock('@/auth/governanceSession', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/auth/governanceSession')>()),
  readGovernanceIdentity: vi.fn().mockResolvedValue({ credential: 'one' }),
}));
const chainFixture = () => ({
  data: {
    drep: { id: 'one', name: null, delegators: null, stakeLovelace: null },
    epoch: 612,
    actions: [],
  },
});
const originalLocks = Object.getOwnPropertyDescriptor(navigator, 'locks');
function mockLocks(lock: object | null) {
  Object.defineProperty(navigator, 'locks', {
    configurable: true,
    value: {
      request: async (
        _key: string,
        _options: unknown,
        run: (value: object | null) => unknown,
      ) => run(lock),
    },
  });
}
afterEach(() => {
  vi.unstubAllGlobals();
  if (originalLocks) Object.defineProperty(navigator, 'locks', originalLocks);
  else Reflect.deleteProperty(navigator, 'locks');
});
const ref = (n: number) => `${n.toString(16).padStart(64, '0')}#0`;
const vote = (n: number): BallotEntry => ({
  action: ref(n),
  choice: 'yes',
  rationale: null,
  includeSurvey: true,
  inBallot: true,
  removedReason: null,
});
function wrap(
  ui: React.ReactNode,
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } }),
) {
  return {
    client,
    ...render(
      <QueryClientProvider client={client}>
        <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
          {ui}
        </NextIntlClientProvider>
      </QueryClientProvider>,
    ),
  };
}
function groups(votes: BallotEntry[]) {
  return votes.map((v) => ({
    votes: [{ ...v, survey: null }],
    size: 900,
    maxTxSize: 2048,
    overheadBytes: 300,
    voteBytes: [600],
    feeLovelace: '200000',
  }));
}
beforeEach(() => {
  api.entries = [];
  api.get.mockImplementation(async (url: string) =>
    url === '/voting-center/queue'
      ? chainFixture()
      : { data: { entries: api.entries } },
  );
  api.put.mockImplementation(async (url: string, value: BallotEntry) => {
    const draft = url.match(/\/([^/]+)\/rationale-draft$/);
    if (draft) {
      const action = decodeURIComponent(draft[1]);
      const { text } = value as unknown as { text: string };
      api.entries = api.entries.map((entry) =>
        entry.action === action
          ? { ...entry, rationaleDraft: text.trim() ? text : null }
          : entry,
      );
      return { data: { entries: api.entries } };
    }
    const action = decodeURIComponent(url.split('/').at(-1)!);
    api.entries = [
      ...api.entries.filter((entry) => entry.action !== action),
      { ...value, action, removedReason: null },
    ];
    return { data: { entries: api.entries } };
  });
  api.post.mockImplementation(
    async (_url: string, body: { votes: BallotEntry[] }) => ({
      data: { groups: groups(body.votes) },
    }),
  );
});
test('loading and empty states do not show a dock or invent a transaction plan', async () => {
  let done!: (value: unknown) => void;
  api.get.mockReturnValueOnce(
    new Promise((resolve) => {
      done = resolve;
    }),
  );
  const { container } = wrap(<Ballot credential="one" queue />);
  expect(screen.getByText('Loading your ballot…')).toBeInTheDocument();
  done({ data: { entries: [] } });
  expect(await screen.findByText(/No votes yet/)).toBeInTheDocument();
  expect(container.querySelector('.ballot-dock')).toBeNull();
  expect(api.post).not.toHaveBeenCalled();
});
test('uses only the server split, live limit and per-vote bytes for two cards; colours also have written choices', async () => {
  api.entries = [vote(1), vote(2)];
  wrap(<Ballot credential="one" queue />);
  expect(await screen.findByText('Transaction 1 of 2')).toBeInTheDocument();
  expect(screen.getByText('Transaction 2 of 2')).toBeInTheDocument();
  expect(screen.getAllByText(/900 of 2,048 bytes/)).toHaveLength(2);
  expect(
    screen.getByRole('img', { name: 'Transaction 1 is 44% full' }),
  ).toBeInTheDocument();
  expect(screen.getAllByText('Yes')).toHaveLength(2);
  expect(screen.queryByText(/about/)).not.toBeInTheDocument();
});
test('a changed ballot shows the previous server estimate as about and cannot sign it; a failed plan permits retry', async () => {
  api.entries = [vote(1)];
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  wrap(<Ballot credential="one" queue />, client);
  await vi.waitFor(() =>
    expect(
      screen.getByRole('button', { name: 'Review and sign' }),
    ).toBeEnabled(),
  );
  let fail!: (error: Error) => void;
  api.post.mockReturnValueOnce(
    new Promise((_resolve, reject) => {
      fail = reject;
    }),
  );
  client.setQueryData(ballotKey('one'), { entries: [vote(1), vote(2)] });
  expect(await screen.findByText(/about 900/)).toBeInTheDocument();
  expect(
    screen.getByRole('button', { name: 'Review and sign' }),
  ).toBeDisabled();
  fail(new Error('offline'));
  expect(
    await screen.findByText(/transaction plan is unavailable/),
  ).toBeInTheDocument();
  expect(screen.getByText(/about 900/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(await screen.findByText('Transaction 2 of 2')).toBeInTheDocument();
});
test('choice and remove survive another client: removing preserves the saved choice, rationale and survey setting', async () => {
  api.entries = [
    {
      ...vote(1),
      rationale: { url: 'ipfs://anchor', hash: 'a'.repeat(64) },
      includeSurvey: false,
    },
  ];
  const first = wrap(<BallotChoiceControls credential="one" action={ref(1)} />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Remove from ballot' }),
  );
  await vi.waitFor(() => expect(api.entries[0].inBallot).toBe(false));
  first.unmount();
  wrap(<BallotChoiceControls credential="one" action={ref(1)} />);
  await vi.waitFor(() =>
    expect(screen.getByRole('radio', { name: 'Yes' })).toBeChecked(),
  );
  expect(
    screen.queryByRole('button', { name: 'Remove from ballot' }),
  ).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Add to ballot' }));
  await vi.waitFor(() => expect(api.entries[0].inBallot).toBe(true));
  fireEvent.click(
    await screen.findByRole('button', { name: 'Remove from ballot' }),
  );
  await vi.waitFor(() => expect(api.entries[0].inBallot).toBe(false));
  fireEvent.click(screen.getByRole('radio', { name: 'No' }));
  await vi.waitFor(() =>
    expect(api.entries[0]).toMatchObject({
      choice: 'no',
      inBallot: true,
      includeSurvey: false,
      rationale: { url: 'ipfs://anchor' },
    }),
  );
});
test('the sheet takes focus and closing returns it to Review', async () => {
  api.entries = [vote(1)];
  wrap(<Ballot credential="one" />);
  const review = await screen.findByRole('button', { name: 'Review' });
  review.focus();
  fireEvent.click(review);
  const dialog = await screen.findByRole('dialog', { name: 'Your ballot' });
  await vi.waitFor(() =>
    expect(dialog.contains(document.activeElement)).toBe(true),
  );
  fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }));
  await vi.waitFor(() => expect(review).toHaveFocus());
});

test('an empty detail ballot still explains why its last action left, without showing the dock', async () => {
  api.entries = [{ ...vote(1), inBallot: false, removedReason: 'closed' }];
  const { container } = wrap(<Ballot credential="one" />);
  expect(
    await screen.findByText(/left the ballot: the action is no longer open/),
  ).toBeInTheDocument();
  expect(container.querySelector('.ballot-dock')).toBeNull();
});

test('only the row being saved announces the save, while every row waits for it', async () => {
  api.entries = [];
  let finish!: () => void;
  const put = api.put.getMockImplementation()!;
  api.put.mockImplementationOnce(
    (url: string, value: BallotEntry) =>
      new Promise((resolve) => {
        finish = () => resolve(put(url, value));
      }),
  );
  wrap(
    <>
      <BallotChoiceControls credential="one" action={ref(1)} />
      <BallotChoiceControls credential="one" action={ref(2)} />
    </>,
  );
  const yes = () => screen.getAllByRole('radio', { name: 'Yes' });
  await vi.waitFor(() =>
    expect(yes()[0]).not.toHaveAttribute('aria-disabled', 'true'),
  );
  fireEvent.click(yes()[0]);
  await vi.waitFor(() =>
    expect(yes()[1]).toHaveAttribute('aria-disabled', 'true'),
  );
  expect(screen.getAllByText('Saving your ballot…')).toHaveLength(1);
  finish();
  await vi.waitFor(() =>
    expect(screen.queryByText('Saving your ballot…')).not.toBeInTheDocument(),
  );
});

test('removes an action that closed after build, rebuilds and does not prompt until the new review is accepted', async () => {
  const signTx = vi.fn();
  const wallet = {
    signTx,
    getChangeAddress: async () => 'addr_test',
    getUtxos: async () => [],
  };
  vi.stubGlobal('cardano', {
    fixture: { name: 'Fixture', enable: async () => wallet },
  });
  mockLocks({});
  api.entries = [vote(1), vote(2)];
  api.post.mockImplementation(
    async (_url: string, body: { votes: BallotEntry[] }) => ({
      data: {
        remaining: 7,
        groups: groups(body.votes).map((group) => ({
          ...group,
          draft: {
            mode: 'sponsored',
            txHash: group.votes[0].action.split('#')[0],
            unsignedTx: 'cafe',
            feeLovelace: '200000',
          },
        })),
      },
    }),
  );
  wrap(<DrepBatch credential="one" actions={[]} ballotEntries={api.entries} />);
  fireEvent.click(screen.getByRole('button', { name: 'Review and sign' }));
  await walkBatch();
  const sign = await screen.findByRole('button', {
    name: 'Sign all transactions',
  });
  api.entries = [
    vote(1),
    { ...vote(2), inBallot: false, removedReason: 'closed' },
  ];
  fireEvent.click(sign);
  expect(await screen.findByText(/left the ballot/)).toBeInTheDocument();
  expect(
    await screen.findByText(/wallet will ask for one approval/),
  ).toBeInTheDocument();
  expect(signTx).not.toHaveBeenCalled();
  expect(api.post).toHaveBeenLastCalledWith(
    expect.stringContaining('/build-ballot'),
    expect.objectContaining({
      votes: [expect.objectContaining({ action: ref(1) })],
    }),
  );
});

test('refuses to review while the same voter has a lock in another tab', async () => {
  const enable = vi.fn();
  vi.stubGlobal('cardano', { fixture: { name: 'Fixture', enable } });
  mockLocks(null);
  wrap(<DrepBatch credential="one" actions={[]} ballotEntries={[vote(1)]} />);
  fireEvent.click(screen.getByRole('button', { name: 'Review and sign' }));
  expect(
    await screen.findByText(/being signed in another tab/),
  ).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Continue' })).toBeDisabled();
  expect(enable).not.toHaveBeenCalled();
});

test.each([
  ['declined', 'Not sent — review these votes again', 0],
  ['confirmed', 'Confirmed', 2],
])(
  'a transaction that spends earlier change is held and is sent only after that one is confirmed (%s)',
  async (first, expected, submissions) => {
    const signTx = vi.fn().mockResolvedValue('cafe');
    if (first === 'declined') signTx.mockRejectedValueOnce({ code: 2 });
    vi.stubGlobal('cardano', {
      fixture: {
        name: 'Fixture',
        enable: async () => ({
          signTx,
          getChangeAddress: async () => 'addr_test',
          getUtxos: async () => [],
        }),
      },
    });
    mockLocks({});
    api.entries = [vote(1), vote(2)];
    const hashes = ['a'.repeat(64), 'b'.repeat(64)];
    const order: string[] = [];
    api.get.mockImplementation(async (url: string) => {
      if (url === '/voting-center/queue') return chainFixture();
      if (!url.includes('/fees/')) return { data: { entries: api.entries } };
      const txHash = url.split('/').at(-1)!;
      order.push(`confirmed ${txHash[0]}`);
      return { data: { txHash, state: 'confirmed' } };
    });
    api.post.mockImplementation(
      async (url: string, body: { votes: BallotEntry[]; txHash: string }) => {
        if (url.endsWith('/fees/submit')) {
          order.push(`submit ${body.txHash[0]}`);
          return { data: { txHash: body.txHash, state: 'submitted' } };
        }
        if (url.endsWith('/remove')) return { data: { entries: [] } };
        return {
          data: {
            remaining: 0,
            groups: groups(body.votes).map((group, index) => ({
              ...group,
              waitsFor: index === 1 ? 0 : undefined,
              draft: {
                mode: 'self-pay',
                txHash: hashes[index],
                unsignedTx: 'cafe',
                feeLovelace: '200000',
              },
            })),
          },
        };
      },
    );
    wrap(
      <DrepBatch credential="one" actions={[]} ballotEntries={api.entries} />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Review and sign' }));
    await walkBatch();
    expect(
      await screen.findByText(
        'Transaction 2 can only be sent after transaction 1 is confirmed.',
      ),
    ).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole('button', { name: 'Sign all transactions' }),
    );
    await vi.waitFor(() => {
      const second = document.querySelector('[data-batch-group="2"]');
      expect(within(second as HTMLElement).getByText(expected)).toBeVisible();
    });
    await vi.waitFor(() =>
      expect(document.activeElement).toHaveAccessibleName('Batch transactions'),
    );
    expect(signTx).toHaveBeenCalledTimes(2);
    expect(order.filter((step) => step.startsWith('submit'))).toHaveLength(
      submissions,
    );
    if (submissions)
      expect(order.indexOf('submit b')).toBeGreaterThan(
        order.indexOf('confirmed a'),
      );
  },
);
test('queue review slides open and closes without losing the builder', async () => {
  wrap(<Ballot credential="one" queue />);
  const column = await screen.findByRole('complementary', {
    name: en.votingCenter.ballot.title,
  });
  const button = screen.getByRole('button', { name: /Review ballot/ });
  expect(column.closest('[inert]')).not.toBeNull();
  fireEvent.click(button);
  expect(button).toHaveAttribute('aria-expanded', 'true');
  expect(column.closest('[inert]')).toBeNull();
  expect(within(column).getByText(en.votingCenter.builder)).toBeVisible();
  fireEvent.click(button);
  expect(button).toHaveAttribute('aria-expanded', 'false');
});

test('a vote’s rationale draft is saved to the server and comes back after a reload', async () => {
  api.entries = [vote(1)];
  const first = wrap(<BallotRationaleDraft credential="one" action={ref(1)} />);
  const box = await screen.findByRole('textbox', {
    name: en.votingCenter.ballot.rationaleLabel,
  });
  fireEvent.input(box, { target: { value: 'Funds a public good.' } });
  fireEvent.blur(box);
  await vi.waitFor(() =>
    expect(api.put).toHaveBeenCalledWith(
      `/voting-center/ballot/${encodeURIComponent(ref(1))}/rationale-draft`,
      { text: 'Funds a public good.' },
      { params: { credential: 'one' } },
    ),
  );
  first.unmount();
  wrap(<BallotRationaleDraft credential="one" action={ref(1)} />);
  expect(
    await screen.findByDisplayValue('Funds a public good.'),
  ).toBeInTheDocument();
});

test('a rationale draft saves once typing pauses, without waiting for blur', async () => {
  api.entries = [vote(1)];
  wrap(<BallotRationaleDraft credential="one" action={ref(1)} />);
  const box = await screen.findByRole('textbox', {
    name: en.votingCenter.ballot.rationaleLabel,
  });
  vi.useFakeTimers();
  try {
    fireEvent.input(box, { target: { value: 'Draft' } });
    expect(api.put).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(api.put).toHaveBeenCalledTimes(1);
  } finally {
    vi.useRealTimers();
  }
});

test('no rationale box before a vote is chosen', async () => {
  wrap(<BallotRationaleDraft credential="one" action={ref(1)} />);
  await vi.waitFor(() => expect(api.get).toHaveBeenCalled());
  expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
});

test('walks the batch one decision at a time and discards a reviewed build when an earlier step changes', async () => {
  const signTx = vi.fn();
  const enable = vi.fn(async () => ({
    signTx,
    getChangeAddress: async () => 'addr_test',
    getUtxos: async () => [],
  }));
  vi.stubGlobal('cardano', {
    fixture: { name: 'Fixture', enable },
    other: { name: 'Fixture', enable },
  });
  mockLocks({});
  api.entries = [vote(1), vote(2)];
  api.post.mockImplementation(
    async (_url: string, body: { votes: BallotEntry[] }) => ({
      data: {
        remaining: 7,
        groups: groups(body.votes).map((group) => ({
          ...group,
          draft: {
            mode: 'self-pay',
            txHash: group.votes[0].action.split('#')[0],
            unsignedTx: 'cafe',
            feeLovelace: '200001',
          },
        })),
      },
    }),
  );
  wrap(<DrepBatch credential="one" actions={[]} ballotEntries={api.entries} />);
  fireEvent.click(screen.getByRole('button', { name: 'Review and sign' }));
  const dialog = within(
    await screen.findByRole('dialog', { name: 'Review and sign' }),
  );
  const step = (name: string) =>
    dialog.getByRole('button', { name: new RegExp(name) });
  expect(await dialog.findAllByText('Yes')).toHaveLength(2);
  expect(step('Your ballot')).toHaveAttribute('aria-expanded', 'true');
  expect(step('Wallet')).toHaveAttribute('aria-expanded', 'false');
  expect(step('Your ballot')).not.toHaveFocus();
  fireEvent.click(dialog.getByRole('button', { name: 'Continue' }));
  expect(step('Transaction fee')).toHaveAttribute('aria-expanded', 'true');
  expect(step('Transaction fee')).toHaveFocus();
  fireEvent.click(dialog.getByRole('button', { name: 'I’ll pay the fee' }));
  expect(step('Add a donation')).toHaveAttribute('aria-expanded', 'true');
  fireEvent.click(dialog.getByRole('button', { name: '5 ADA' }));
  expect(step('Wallet')).toHaveAttribute('aria-expanded', 'true');
  expect(step('Add a donation')).toHaveTextContent('5 ADA');
  fireEvent.click(dialog.getByRole('button', { name: 'Fixture (fixture)' }));
  const total = await dialog.findByText(/You pay .* in total/);
  expect.soft(total).toHaveTextContent('5.400002');
  expect.soft(dialog.queryAllByText(/0\.200001/)).toHaveLength(2);
  expect(step('Wallet')).toHaveTextContent('Fixture (fixture)');
  expect(api.post).toHaveBeenLastCalledWith(
    expect.stringContaining('/build-ballot'),
    expect.objectContaining({
      fee: expect.objectContaining({
        mode: 'self-pay',
        donationLovelace: '5000000',
      }),
    }),
  );
  expect(signTx).not.toHaveBeenCalled();
  fireEvent.click(step('Transaction fee'));
  expect(step('Transaction fee')).toHaveAttribute('aria-expanded', 'true');
  expect(
    dialog.queryByRole('button', { name: 'Sign all transactions' }),
  ).not.toBeInTheDocument();
  expect(step('Review transactions')).toHaveAttribute('aria-disabled', 'true');
  expect(signTx).not.toHaveBeenCalled();
});

test('moves back to the fee step when 1694.io cannot sponsor the batch', async () => {
  vi.stubGlobal('cardano', {
    fixture: {
      name: 'Fixture',
      enable: async () => ({
        signTx: vi.fn(),
        getChangeAddress: async () => 'addr_test',
        getUtxos: async () => [],
      }),
    },
  });
  mockLocks({});
  api.entries = [vote(1)];
  api.post.mockRejectedValue({
    response: { data: { code: 'sponsorship_limit_reached' } },
  });
  wrap(<DrepBatch credential="one" actions={[]} ballotEntries={api.entries} />);
  fireEvent.click(screen.getByRole('button', { name: 'Review and sign' }));
  await walkBatch();
  const dialog = within(
    screen.getByRole('dialog', { name: 'Review and sign' }),
  );
  expect(
    await dialog.findByText(/used your 10 sponsored transactions/),
  ).toBeVisible();
  expect(
    dialog.getByRole('button', { name: '1694.io pays the fee' }),
  ).toBeDisabled();
  expect(
    dialog.getByRole('button', { name: 'I’ll pay the fee' }),
  ).toBeEnabled();
});
