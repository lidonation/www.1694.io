import { render, screen, fireEvent, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { beforeEach, expect, test, vi } from 'vitest';
import { Ballot } from '@/components/votingCenter/Ballot';
import { BallotChoiceControls } from '@/components/votingCenter/BallotChoiceControls';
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
  api.get.mockImplementation(async () => ({ data: { entries: api.entries } }));
  api.put.mockImplementation(async (url: string, value: BallotEntry) => {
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
