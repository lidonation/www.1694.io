import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import type { ComponentProps } from 'react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { TransactionPage } from '@/components/transactions/TransactionPage';
import { resetPreferences, setPreference } from '@/lib/preferences/store';
import { saveReceipt, type NewReceipt } from '@/lib/transactions/receipts';
import type { ChainAnswer } from '@/lib/transactions/status';
import messages from '../../../messages/en.json';

const m = vi.hoisted(() => ({
  chain: vi.fn<(hash: string) => Promise<unknown>>(),
  fees: vi.fn<(hash: string) => Promise<unknown>>(),
  surveys: vi.fn<() => Promise<unknown>>(),
  queue: vi.fn<() => Promise<unknown>>(),
}));
vi.mock('@/services/requests/getTransactionStatus', () => ({
  getTransactionStatus: m.chain,
}));
vi.mock('@/lib/cardano/votingCenterFees', async (original) => ({
  ...(await original<object>()),
  checkVotingFees: m.fees,
}));
vi.mock('@/services/requests/surveys', () => ({ getSurveys: m.surveys }));
vi.mock('@/services/requests/votingCenter', async (original) => ({
  ...(await original<object>()),
  getDrepQueue: m.queue,
}));
vi.mock('@/navigation', () => ({
  Link: ({ children, ...props }: ComponentProps<'a'>) => (
    <a {...props}>{children}</a>
  ),
}));

const hash = 'ab'.repeat(32);
const other = 'cd'.repeat(32);
const third = 'ef'.repeat(32);
const survey = '12'.repeat(32);
const missing: ChainAnswer = { state: 'not_found' };
const at = (confirmations: number): ChainAnswer => ({
  state: 'on_chain',
  block: { hash: '34'.repeat(32), height: 12_846_310, time: 1_798_000_000 },
  confirmations,
});
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms + 1));
/** Moves the clock without running every poll in between. */
const later = async (ms: number) => {
  vi.setSystemTime(Date.now() + ms);
  await pass(5_000);
};

async function open(id = hash) {
  const view = render(
    <QueryClientProvider client={new QueryClient()}>
      <NextIntlClientProvider locale="en" messages={messages} timeZone="UTC">
        <TransactionPage hash={id} />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
  await pass(0);
  return view;
}
const heading = () => screen.getByRole('heading', { level: 1 }).textContent;

const poll = (over: object = {}): NewReceipt => ({
  fees: true,
  transactions: [{ hash }],
  subject: {
    kind: 'poll',
    survey: { tx: survey, index: 0, title: 'Treasury reporting' },
    role: 'stakeholder',
    credential: 'stake1u9',
    answer: 'Every quarter',
    sealed: false,
    ...over,
  },
});

beforeEach(() => {
  localStorage.clear();
  resetPreferences();
  vi.clearAllMocks();
  vi.useFakeTimers({ now: Date.UTC(2026, 11, 23) });
  m.chain.mockResolvedValue(missing);
  m.fees.mockResolvedValue({ txHash: hash, state: 'submitted' });
  m.surveys.mockResolvedValue({ kind: 'ok', data: { data: [] } });
  m.queue.mockResolvedValue({ actions: [] });
});
afterEach(() => vi.useRealTimers());

test('the person who signed sees every state, with what they signed', async () => {
  saveReceipt(poll());
  await open();
  expect(heading()).toBe('Sending your answer');
  expect(screen.getByText('Every quarter')).toBeInTheDocument();
  expect(screen.getByText('Waiting for a block')).toBeInTheDocument();

  m.chain.mockResolvedValue(at(7));
  await pass(5_000);
  expect(heading()).toBe('Your answer is on chain');
  expect(screen.getByText('7 of 20 confirmations')).toBeInTheDocument();
  expect(screen.getByText('Block 12,846,310')).toBeInTheDocument();
  expect(screen.getByText(/You can leave now/)).toBeInTheDocument();

  m.chain.mockRejectedValue(new Error('503'));
  await pass(10_000);
  expect(heading()).toBe('We cannot check the chain right now');
  expect(
    screen.getByText('Last known: 7 of 20 confirmations'),
  ).toBeInTheDocument();

  m.chain.mockResolvedValue(at(20));
  await pass(30_000);
  expect(heading()).toBe('Your answer is settled');
  expect(document.body.textContent).not.toMatch(/irreversib|final/i);
});

test('after 5 minutes it asks not to send again and keeps checking', async () => {
  saveReceipt(poll());
  await open();
  await later(5 * 60_000);
  expect(heading()).toBe('This is taking longer than usual');
  expect(screen.getByText(/please do not send it again/)).toBeInTheDocument();
  m.chain.mockResolvedValue(at(1));
  await pass(30_000);
  expect(heading()).toBe('Your answer is on chain');
});

test('a refusal says what was kept and leads back to sign again', async () => {
  saveReceipt(poll());
  m.fees.mockResolvedValue({ txHash: hash, state: 'rejected' });
  await open();
  expect(heading()).toBe('Your answer was not recorded');
  expect(screen.getByText(/Your answers are still here/)).toBeInTheDocument();
  expect(
    screen.getByRole('link', { name: 'Review and sign again' }),
  ).toHaveAttribute('href', `/cardano-governance-surveys/${survey}/0`);
  expect(screen.queryByRole('link', { name: /Cardanoscan/ })).toBeNull();
});

test.each([
  [missing, 'Waiting for a block'],
  [at(3), 'This transaction is on chain'],
  [at(20), 'This transaction is settled'],
])('anyone else sees only chain facts (%#)', async (answer, title) => {
  m.chain.mockResolvedValue(answer);
  await open();
  expect(heading()).toBe(title);
  const text = document.body.textContent;
  expect(text).not.toMatch(/\byou(r|rs)?\b/i);
  expect(text).not.toMatch(/answer|voting as|stakeholder/i);
  expect(screen.queryByRole('heading', { name: 'What next' })).toBeNull();
  expect(m.fees).not.toHaveBeenCalled();
});

test('a visitor to a slow transaction is not told what they sent', async () => {
  await open();
  await later(5 * 60_000);
  expect(heading()).toBe('This is taking longer than usual');
  expect(document.body.textContent).not.toMatch(/\byou(r|rs)?\b/i);
});

test('a sealed answer is never shown, even beside its receipt', async () => {
  saveReceipt(poll({ sealed: true, answer: null }));
  await open();
  expect(screen.getByText(/^Sealed until/)).toBeInTheDocument();
  expect(JSON.stringify(localStorage)).not.toContain('Every quarter');
});

test('waiting offers only what does not depend on the result', async () => {
  saveReceipt(poll());
  await open();
  const names = () =>
    within(screen.getByRole('list'))
      .getAllByRole('link')
      .map((link) => link.getAttribute('href'));
  expect(names()).toEqual(['/voters/stake1u9']);
  m.chain.mockResolvedValue(at(1));
  await pass(5_000);
  expect(names()).toEqual([
    `/cardano-governance-surveys/${survey}/0#survey-responses`,
    '/voters/stake1u9',
  ]);
  expect(
    screen.getByText('Listed once the survey index updates'),
  ).toBeInTheDocument();
});

test('another poll shows only when one is open and not answered yet', async () => {
  const row = (tx_hash: string) => ({ tx_hash, survey_index: 0, valid: true });
  m.surveys.mockResolvedValue({
    kind: 'ok',
    data: { data: [row(survey), row(other)] },
  });
  saveReceipt(poll());
  await open();
  await pass(0);
  expect(
    screen.getByRole('link', { name: /Answer another open poll/ }),
  ).toHaveAttribute('href', `/cardano-governance-surveys/${other}/0`);
});

const actions = (count: number) =>
  Array.from({ length: count }, (_, i) => `${third}#${i}`);

test('a batch follows the least advanced, and names the one that failed', async () => {
  saveReceipt({
    fees: true,
    subject: { kind: 'batch', role: 'drep', credential: 'drep1x' },
    transactions: [
      { hash, actions: actions(8) },
      { hash: other, actions: actions(3) },
      { hash: third, actions: actions(1) },
    ],
  });
  m.chain.mockImplementation(async (id) => (id === hash ? at(20) : missing));
  m.fees.mockImplementation(async (id) => ({
    txHash: id,
    state: id === third ? 'rejected' : 'submitted',
  }));
  await open(other);
  expect(heading()).toBe('Sending your 12 votes');
  expect(screen.getByRole('alert')).toHaveTextContent(
    'Transaction 3 did not reach the chain. Its votes are still in your ballot.',
  );
  const rows = screen
    .getAllByRole('listitem')
    .filter((row) => /^Transaction \d/.test(row.textContent ?? ''));
  expect(rows).toHaveLength(3);
  expect(rows[0]).toHaveTextContent('20 confirmations, settled');
  expect(rows[1]).toHaveTextContent('Waiting');
  expect(rows[2]).toHaveTextContent('Not accepted');
  expect(within(rows[0]).getByText(hash)).toBeInTheDocument();
  expect(
    within(rows[0]).getByRole('link', { name: /Cardanoscan/ }),
  ).toHaveAttribute('href', expect.stringContaining(hash));

  m.chain.mockImplementation(async (id) => (id === third ? missing : at(20)));
  await pass(10_000);
  expect(heading()).toBe('Some votes were not recorded');
});

test.each([
  ['cardanoscan', /cardanoscan\.io\/transaction\//],
  ['cexplorer', /cexplorer\.io\/tx\//],
  ['adastat', /adastat\.net\/transactions\//],
] as const)('the explorer link follows the %s preference', async (id, url) => {
  setPreference('explorer', id);
  m.chain.mockResolvedValue(at(1));
  await open();
  const link = screen.getByRole('link', { name: /^View on/ });
  expect(link.getAttribute('href')).toMatch(url);
  expect(link.getAttribute('href')).toContain(hash);
});

test('a new confirmation is not announced; a new state is', async () => {
  saveReceipt(poll());
  m.chain.mockResolvedValue(at(2));
  const { container } = await open();
  const live = container.querySelector('[aria-live="polite"]')!;
  const before = live.innerHTML;
  m.chain.mockResolvedValue(at(3));
  await pass(10_000);
  expect(screen.getByText('3 of 20 confirmations')).toBeInTheDocument();
  expect(live.innerHTML).toBe(before);
  expect(live.textContent).toBe('Your answer is on chain');
});

test('a published survey copies its public address', async () => {
  const write = vi.fn(async () => undefined);
  vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText: write } });
  saveReceipt({
    fees: true,
    transactions: [{ hash }],
    subject: { kind: 'survey', title: 'Treasury reporting', questions: 1 },
  });
  m.chain.mockResolvedValue(at(1));
  await open();
  fireEvent.click(screen.getByRole('button', { name: /Copy the survey link/ }));
  await pass(0);
  expect(write).toHaveBeenCalledWith(
    `${window.location.origin}/en/cardano-governance-surveys/${hash}/0`,
  );
  vi.unstubAllGlobals();
});
