import { act, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createAgent } from '@ui-sdk/react/agent';
import { NextIntlClientProvider } from 'next-intl';
import type { ComponentProps } from 'react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { TransactionTracker } from '@/components/transactions/TransactionTracker';
import { TransactionPage } from '@/components/transactions/TransactionPage';
import { CONFIGURED_NETWORK_ID } from '@/constants/urls';
import {
  findReceipt,
  saveReceipt,
  transactionPath,
} from '@/lib/transactions/receipts';
import {
  readProfileOperation,
  writeProfileOperation,
} from '@/lib/profileOperation';
import type { ChainAnswer } from '@/lib/transactions/status';
import {
  readVoteReceipt,
  writeVoteReceipt,
} from '@/lib/votingCenterVoteReceipt';
import messages from '../../../messages/en.json';

const m = vi.hoisted(() => ({
  chain: vi.fn<(hash: string) => Promise<unknown>>(),
  fees: vi.fn<(hash: string) => Promise<unknown>>(),
  removeVote: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  metadata: vi.fn<(id: string) => Promise<string | null>>(),
  pathname: '/dreps/list',
}));
vi.mock('@/services/requests/getTransactionStatus', () => ({
  getTransactionStatus: m.chain,
}));
vi.mock('@/lib/cardano/votingCenterFees', async (original) => ({
  ...(await original<object>()),
  checkVotingFees: m.fees,
}));
vi.mock('@/lib/profilePublication', () => ({
  publishedProfileSources: { chain: async () => true, metadata: m.metadata },
}));
vi.mock('@/services/requests/votingCenterBallot', async (original) => ({
  ...(await original<object>()),
  removeBallotVote: m.removeVote,
}));
vi.mock('@/navigation', () => ({
  Link: ({ children, ...props }: ComponentProps<'a'>) => (
    <a {...props}>{children}</a>
  ),
  usePathname: () => m.pathname,
}));
// The panel is split out of the shell bundle; load it eagerly here.
vi.mock('next/dynamic', async () => {
  const { TrackerPanel } =
    await import('@/components/transactions/TrackerPanel');
  return { default: () => TrackerPanel };
});

const hash = 'ab'.repeat(32);
const other = 'cd'.repeat(32);
const action = `${'12'.repeat(32)}#0`;
const missing: ChainAnswer = { state: 'not_found' };
const at = (confirmations: number): ChainAnswer => ({
  state: 'on_chain',
  block: { hash: '34'.repeat(32), height: 100, time: 1 },
  confirmations,
});
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms + 1));
const tracker = () =>
  screen.queryByRole('region', { name: 'Transaction tracker' });

async function open(withPage = false) {
  const view = render(
    <QueryClientProvider client={new QueryClient()}>
      <NextIntlClientProvider locale="en" messages={messages} timeZone="UTC">
        {withPage && <TransactionPage hash={hash} />}
        <TransactionTracker />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
  await pass(0);
  return view;
}
const vote = (id = hash) =>
  saveReceipt({
    fees: true,
    transactions: [{ hash: id, actions: [action] }],
    subject: {
      kind: 'vote',
      action,
      title: 'Fund open source tooling',
      choice: 'yes',
      rationale: false,
      credential: 'drep1x',
    },
  });
const scope = {
  credential: 'drep1x',
  actionRef: action,
  network: CONFIGURED_NETWORK_ID,
};
const ballot = {
  choice: 'yes',
  rationale: null,
  includeSurvey: false,
  inBallot: true,
} as const;
const holdVote = (id = hash) =>
  writeVoteReceipt(scope, {
    hash: id,
    choice: 'yes',
    survey: false,
    accepted: true,
    signedAt: Date.now(),
    ballot,
  });

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  vi.useFakeTimers({ now: Date.UTC(2026, 11, 23) });
  m.pathname = '/dreps/list';
  m.chain.mockResolvedValue(missing);
  m.fees.mockResolvedValue({ txHash: hash, state: 'submitted' });
  m.removeVote.mockResolvedValue(undefined);
});
afterEach(() => vi.useRealTimers());

test('nothing sent, nothing shown and nothing asked', async () => {
  await open();
  expect(tracker()).toBeNull();
  expect(m.chain).not.toHaveBeenCalled();
});

test('it follows across a reload, says settled once, then goes away', async () => {
  vote();
  const first = await open();
  expect(tracker()).toHaveTextContent('Sending your vote');
  expect(
    screen.getByRole('link', { name: 'Open confirmation page' }),
  ).toHaveAttribute('href', transactionPath(hash));
  first.unmount();

  m.chain.mockResolvedValue(at(6));
  const second = await open();
  expect(tracker()).toHaveTextContent('6 of 20 confirmations');
  m.chain.mockResolvedValue(at(20));
  await pass(10_000);
  expect(screen.getByRole('status')).toHaveTextContent('Your vote is settled');
  await pass(8_000);
  expect(tracker()).toBeNull();
  second.unmount();
  await open();
  expect(tracker()).toBeNull();
});

test('hiding it keeps the receipt and the follow-up', async () => {
  vote();
  holdVote();
  await open();
  fireEvent.click(screen.getByRole('button', { name: 'Hide tracker' }));
  expect(tracker()).toBeNull();
  m.chain.mockResolvedValue(at(1));
  await pass(5_000);
  await pass(0);
  expect(tracker()).toBeNull();
  expect(readVoteReceipt(scope)).toBeNull();
  expect(findReceipt(hash)?.transactions[0].handled).toBe('landed');
});

test('several transactions share one summary', async () => {
  vote();
  saveReceipt({
    transactions: [{ hash: other }],
    subject: { kind: 'retirement', drepId: 'drep1x' },
  });
  m.chain.mockImplementation(async (id) => (id === other ? at(4) : missing));
  await open();
  expect(screen.getAllByRole('region')).toHaveLength(1);
  expect(tracker()).toHaveTextContent('2 transactions in progress');
  expect(tracker()).toHaveTextContent('Waiting for a block');
  fireEvent.click(
    screen.getByRole('button', { name: 'Show all transactions' }),
  );
  expect(
    screen.getAllByRole('link').map((link) => link.getAttribute('href')),
  ).toEqual([transactionPath(other), transactionPath(hash)]);
});

test('it stays off the transaction page and shares that page’s requests', async () => {
  vote();
  m.pathname = transactionPath(hash);
  await open(true);
  expect(tracker()).toBeNull();
  expect(m.chain).toHaveBeenCalledTimes(1);
  await pass(5_000);
  expect(m.chain).toHaveBeenCalledTimes(2);
  m.chain.mockResolvedValue(at(20));
  await pass(5_000);
  await pass(0);
  expect(findReceipt(hash)?.doneAt).toBeDefined();
  expect(tracker()).toBeNull();
});

test('landing clears the vote and its ballot entry exactly once', async () => {
  vote();
  holdVote();
  await open();
  m.chain.mockResolvedValue(at(1));
  await pass(5_000);
  await pass(10_000);
  expect(m.removeVote).toHaveBeenCalledOnce();
  expect(m.removeVote).toHaveBeenCalledWith('drep1x', action, ballot);
  expect(readVoteReceipt(scope)).toBeNull();
});

test('a vote the ballot could not drop stays guarded against a second send', async () => {
  vote();
  holdVote();
  m.removeVote.mockRejectedValue(new Error('offline'));
  await open();
  m.chain.mockResolvedValue(at(1));
  await pass(5_000);
  await pass(0);
  expect(readVoteReceipt(scope)).not.toBeNull();
});

test('a newer vote on the same action is left alone', async () => {
  vote();
  holdVote(other);
  await open();
  m.chain.mockResolvedValue(at(1));
  await pass(5_000);
  await pass(0);
  expect(m.removeVote).not.toHaveBeenCalled();
  expect(readVoteReceipt(scope)?.hash).toBe(other);
});

test('a refusal frees the vote and stays until its page is opened', async () => {
  vote();
  holdVote();
  m.fees.mockResolvedValue({ txHash: hash, state: 'rejected' });
  const view = await open();
  await pass(0);
  expect(tracker()).toHaveTextContent('Your vote was not recorded');
  expect(readVoteReceipt(scope)).toBeNull();
  await pass(60_000);
  expect(tracker()).not.toBeNull();
  view.unmount();
  m.pathname = transactionPath(hash);
  await open(true);
  expect(findReceipt(hash)?.doneAt).toBeDefined();
});

test('every control has a name an agent can use', async () => {
  vote();
  await open();
  const controls = createAgent()
    .snapshot()
    .filter((entry) => !entry.offPage && entry.component !== 'more');
  expect(controls.map(({ label }) => label)).toContain('Hide tracker');
  for (const { label, component } of controls)
    expect(label, component).toBeTruthy();
});

test('a profile update is followed until the DRep index has it', async () => {
  const profile = {
    drepId: 'drep1x',
    stakeAddress: 'stake1x',
    network: 0,
  };
  const metadataHash = '56'.repeat(32);
  writeProfileOperation({
    ...profile,
    version: 1,
    id: 'op',
    url: 'https://example.com/profile.json',
    metadataHash,
    draftSavedAt: 1,
    startedAt: Date.now(),
    updatedAt: Date.now(),
    state: 'submitted',
    txHash: hash,
  });
  saveReceipt({
    transactions: [{ hash }],
    subject: { kind: 'profile', ...profile },
  });
  m.chain.mockResolvedValue(at(1));
  m.metadata.mockResolvedValue(null);
  await open();
  await pass(5_000);
  expect(readProfileOperation(profile)?.state).toBe('confirmed');
  expect(findReceipt(hash)?.transactions[0].handled).toBeUndefined();
  m.metadata.mockResolvedValue(metadataHash);
  await pass(15_000);
  expect(readProfileOperation(profile)?.state).toBe('published');
});
