vi.mock('@/hooks/useGetSingleDRepQuery', () => ({
  useGetSingleDRepQuery: () => ({ dRep: { voting_power: 1000000000 } }),
}));
import { act, fireEvent, screen, within } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import DRepDelegators from '@/components/atoms/DRepDelegators';
import { expectNoAxeViolations, renderUi } from './ui/helpers';
import en from '../../../messages/en.json';
import type { Delegator } from '../../../types/api';

const nav = vi.hoisted(() => ({
  params: 'order=desc&network=preview',
  push: vi.fn(),
}));
const query = vi.hoisted(() => ({
  rows: [] as Delegator[],
  stakeEpoch: 593 as number | null,
  currentEpoch: 594 as number | null,
  hasNextPage: false,
  isLoading: false,
  isFetching: false,
  isFetchingNextPage: false,
  isError: false,
  isNextPageError: false,
  isStaleCursor: false,
  fetchNextPage: vi.fn(),
  refetch: vi.fn(),
  restart: vi.fn(),
}));
const hook = vi.hoisted(() => vi.fn());
vi.mock('@/hooks/useGetDRepDelegators', () => ({
  useGetDRepDelegatorsQuery: (...args: unknown[]) => {
    hook(...args);
    return query;
  },
}));
vi.mock('next/navigation', async (original) => ({
  ...(await original<typeof import('next/navigation')>()),
  useSearchParams: () => new URLSearchParams(nav.params),
  usePathname: () => '/en/dreps/drep1example/delegators',
  useRouter: () => ({ push: nav.push }),
}));
const address =
  'stake1u8k40000000000000000000000000000000000000000000000000q2m7';
const writeText = vi.fn();
const hash = (n: number) => String(n).padStart(64, '0');
function rows(): Delegator[] {
  return [
    {
      stakeAddress: address,
      votingPower: '4218402.11',
      delegationEpoch: 571,
      txHash: hash(1),
    },
    {
      stakeAddress: 'stake1second',
      votingPower: '0',
      delegationEpoch: 593,
      txHash: hash(2),
    },
    {
      stakeAddress: 'stake1third',
      votingPower: '0',
      delegationEpoch: 594,
      txHash: hash(3),
    },
  ];
}
beforeEach(() => {
  nav.params = 'order=desc&network=preview';
  nav.push.mockReset();
  hook.mockClear();
  Object.assign(query, {
    rows: rows(),
    stakeEpoch: 593,
    currentEpoch: 594,
    hasNextPage: true,
    isLoading: false,
    isFetching: false,
    isFetchingNextPage: false,
    isError: false,
    isNextPageError: false,
    isStaleCursor: false,
  });
  query.fetchNextPage.mockReset();
  query.refetch.mockReset();
  query.restart.mockReset();
  writeText.mockReset().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText },
  });
});
function view() {
  return renderUi(<DRepDelegators voterId="drep1example" />);
}
function rerenderView(v: ReturnType<typeof view>) {
  v.rerender(
    <NextIntlClientProvider locale="en" messages={en}>
      <DRepDelegators voterId="drep1example" />
    </NextIntlClientProvider>,
  );
}

test('reads newest first by default and renders the loaded delegators with the snapshot caption', async () => {
  nav.params = 'network=preview';
  const v = view();
  expect(hook).toHaveBeenLastCalledWith('drep1example', 'desc');
  const table = screen.getByRole('table');
  expect(within(table).getAllByRole('columnheader')).toHaveLength(6);
  expect(screen.getByText('3 delegators shown')).toBeInTheDocument();
  expect(
    screen.getByText(
      'Amounts come from the epoch 593 stake snapshot. A delegation made after it shows ₳0 until the next snapshot.',
    ),
  ).toBeInTheDocument();
  expect(
    within(table).getByRole('img', { name: '₳\u00a04,218,402.11' }),
  ).toBeInTheDocument();
  expect(within(table).getByText('23 epochs')).toBeInTheDocument();
  expect(within(table).getByText('1 epoch')).toBeInTheDocument();
  expect(within(table).getByText('0 epochs')).toBeInTheDocument();
  expect(
    screen.getByRole('columnheader', { name: /Delegating since/ }),
  ).toHaveAttribute('aria-sort', 'descending');
  expect(screen.queryByRole('navigation')).toBeNull();
  expect(
    screen.queryByRole('button', { name: 'Indexed voting power' }),
  ).toBeNull();
  await expectNoAxeViolations(v.container);
});

test('Load more fetches the next gateway page and disappears at the end', () => {
  const v = view();
  fireEvent.click(screen.getByRole('button', { name: 'Load more' }));
  expect(query.fetchNextPage).toHaveBeenCalledOnce();
  query.hasNextPage = false;
  rerenderView(v);
  expect(screen.queryByRole('button', { name: 'Load more' })).toBeNull();
});

test('a next page in flight keeps the loaded rows and marks the button busy', () => {
  query.isFetching = true;
  query.isFetchingNextPage = true;
  view();
  expect(screen.getAllByRole('row').length).toBeGreaterThan(1);
  expect(
    screen.getByRole('button', { name: /Load more|Loading/ }),
  ).toHaveAttribute('aria-busy', 'true');
});

test('the column header flips to oldest first and drops any other list state', () => {
  view();
  fireEvent.click(screen.getByRole('button', { name: 'Delegating since' }));
  expect(nav.push).toHaveBeenLastCalledWith(
    '/en/dreps/drep1example/delegators?order=asc&network=preview',
    { scroll: false },
  );
});

test('the order select can be found and operated by an agent', async () => {
  const { createAgent } = await import('@ui-sdk/react/agent');
  view();
  const agent = createAgent();
  const select = agent
    .snapshot()
    .find((item) => item.component === 'select' && item.label === 'Sort by');
  expect(select).toBeDefined();
  const selected = await agent.act({
    steps: [{ ref: 'Sort by', action: 'setValue', args: ['asc'] }],
  });
  expect(selected.ok).toBe(true);
  expect(nav.push).toHaveBeenLastCalledWith(
    '/en/dreps/drep1example/delegators?order=asc&network=preview',
    { scroll: false },
  );
});

test('keeps full-copy and voter navigation separate, with stake-specific accessible names', async () => {
  view();
  const table = screen.getByRole('table');
  const copy = within(table).getByRole('button', {
    name: /Copy stake address stake1u8k/,
  });
  expect(copy.closest('a')).toBeNull();
  await act(async () => fireEvent.click(copy));
  expect(writeText).toHaveBeenCalledWith(address);
  expect(nav.push).not.toHaveBeenCalled();
  expect(
    within(table).getAllByRole('link', { name: 'Voter page' })[0],
  ).toHaveAttribute('href', `/en/voters/${address}`);
});

test('a first-page error is never shown as empty and retries the read', () => {
  query.isError = true;
  query.rows = [];
  view();
  expect(
    screen.getByText('We could not load the delegators'),
  ).toBeInTheDocument();
  expect(screen.queryByText('Nobody delegates to this DRep yet')).toBeNull();
  expect(screen.queryByRole('table')).toBeNull();
  expect(screen.getByRole('status')).toHaveTextContent(
    'Delegation count unavailable',
  );
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(query.refetch).toHaveBeenCalledWith({ cancelRefetch: false });
});

test('a failed next page keeps the loaded rows and retries only that page', () => {
  query.isError = true;
  query.isNextPageError = true;
  view();
  expect(screen.getByRole('table')).toBeInTheDocument();
  expect(
    screen.getByText('More delegators could not be loaded.'),
  ).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(query.fetchNextPage).toHaveBeenCalledOnce();
  expect(query.refetch).not.toHaveBeenCalled();
});

test('a stale cursor offers to restart from the newest delegations', () => {
  query.isError = true;
  query.isNextPageError = true;
  query.isStaleCursor = true;
  view();
  expect(
    screen.getByText('The list changed while you were reading it.'),
  ).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Start again' }));
  expect(query.restart).toHaveBeenCalledOnce();
  expect(query.fetchNextPage).not.toHaveBeenCalled();
});

test('loading and true empty are distinct; an unknown count is never announced as zero', () => {
  query.isLoading = true;
  query.isFetching = true;
  query.rows = [];
  const v = view();
  expect(screen.getByRole('status')).toHaveTextContent('Loading delegators…');
  expect(screen.queryByText('0 delegators shown')).toBeNull();
  query.isLoading = false;
  query.isFetching = false;
  query.hasNextPage = false;
  rerenderView(v);
  expect(
    screen.getByText('Nobody delegates to this DRep yet'),
  ).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Load more' })).toBeNull();
});

test('a future epoch never becomes a negative duration', () => {
  query.rows = [
    {
      stakeAddress: 'stake1future',
      delegationEpoch: 595,
      votingPower: '0',
      txHash: hash(9),
    },
  ];
  view();
  expect(screen.queryByText(/-1 epochs|Invalid Date|NaN/)).toBeNull();
  expect(screen.getAllByText('Not available').length).toBeGreaterThan(0);
  expect(screen.getAllByRole('img', { name: '₳\u00a00.00' })).toHaveLength(2);
});

test('formats amounts, epochs and plural messages with the active German locale', async () => {
  const de = (await import('../../../messages/de.json')).default;
  const { render } = await import('@testing-library/react');
  render(
    <NextIntlClientProvider locale="de" messages={de}>
      <DRepDelegators voterId="drep1example" />
    </NextIntlClientProvider>,
  );
  const table = screen.getByRole('table');
  expect(
    within(table).getByRole('img', { name: '₳\u00a04.218.402,11' }),
  ).toBeInTheDocument();
  expect(within(table).getByText('23 Epochen')).toBeInTheDocument();
  expect(within(table).getByText('1 Epoche')).toBeInTheDocument();
  expect(within(table).getByText('0 Epochen')).toBeInTheDocument();
  expect(screen.getAllByText('Delegiert seit').length).toBeGreaterThan(0);
  expect(screen.getAllByText('Delegationsdauer')).toHaveLength(3);
});

test('every locale gives the card start and duration labels distinct text', async () => {
  for (const locale of ['en', 'de', 'ja', 'sw', 'vi', 'zh']) {
    const messages = (await import(`../../../messages/${locale}.json`))
      .default as typeof en;
    expect(messages.delegators.for, locale).not.toBe(messages.delegators.since);
  }
});

test('preserves the exact decimal string in voting power', () => {
  query.rows[0].votingPower = '45000000000.123456';
  view();
  expect(
    screen.getAllByRole('img', { name: '₳\u00a045,000,000,000.123456' }),
  ).toHaveLength(2);
});

test('the wide share column is not sortable and Epoch has its own duration cell', () => {
  view();
  const table = screen.getByRole('table');
  const share = within(table).getByRole('columnheader', {
    name: 'Share of voting power',
  });
  expect(share).toHaveClass('hidden', 'wide:table-cell');
  expect(within(share).queryByRole('button')).toBeNull();
  expect(
    table.querySelectorAll('tbody tr')[0].querySelectorAll('td')[4],
  ).toHaveTextContent('571 · 23 epochs');
});
