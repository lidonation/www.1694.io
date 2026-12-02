vi.mock('@/hooks/useGetSingleDRepQuery', () => ({
  useGetSingleDRepQuery: () => ({ dRep: { voting_power: 1000000000 } }),
}));
import { act, fireEvent, screen, within } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import DRepDelegators from '@/components/atoms/DRepDelegators';
import { expectNoAxeViolations, renderUi } from './ui/helpers';
import en from '../../../messages/en.json';
import type { Delegators } from '../../../types/api';

const nav = vi.hoisted(() => ({
  params: 'page=3&sort=epoch&order=asc&network=preview',
  push: vi.fn(),
}));
const query = vi.hoisted(() => ({
  Delegators: undefined as Delegators | undefined,
  isDelegatorsLoading: false,
  isDelegatorsFetching: false,
  isDelegatorsError: false,
  refetchDelegators: vi.fn(),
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
function response(): Delegators {
  return {
    currentEpoch: 594,
    data: [
      {
        stakeAddress: address,
        votingPower: '4218402.11',
        delegationEpoch: 571,
        delegationTime: '2026-03-14T12:30:00Z',
      },
      { stakeAddress: 'stake1second', votingPower: 0, delegationEpoch: 593 },
      { stakeAddress: 'stake1third', votingPower: null, delegationEpoch: 594 },
    ],
    currentPage: 3,
    itemsPerPage: 24,
    totalPages: 4,
    totalItems: 75,
  };
}
beforeEach(() => {
  nav.params = 'page=3&sort=epoch&order=asc&network=preview';
  nav.push.mockReset();
  hook.mockClear();
  query.Delegators = response();
  query.isDelegatorsLoading = false;
  query.isDelegatorsFetching = false;
  query.isDelegatorsError = false;
  query.refetchDelegators.mockReset();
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

test('reads URL state and renders six column definitions with two wide-only columns, labelled cards and records', async () => {
  const v = view();
  expect(hook).toHaveBeenLastCalledWith('drep1example', 3, 24, 'epoch', 'asc');
  const table = screen.getByRole('table');
  expect(within(table).getAllByRole('columnheader')).toHaveLength(6);
  expect(screen.getByText('75 delegation records')).toBeInTheDocument();
  expect(
    within(table).getByRole('img', { name: '₳\u00a04,218,402.11' }),
  ).toBeInTheDocument();
  expect(within(table).getByText('23 epochs')).toBeInTheDocument();
  expect(within(table).getByText('1 epoch')).toBeInTheDocument();
  expect(within(table).getByText('0 epochs')).toBeInTheDocument();
  expect(screen.getAllByText('Delegating for')).toHaveLength(3);
  expect(v.container.querySelector('table')?.parentElement).toHaveClass(
    'md:block',
  );
  expect(v.container.querySelector('ul[aria-labelledby]')).toHaveClass(
    'md:hidden',
  );
  await expectNoAxeViolations(v.container);
});

test('column sorting toggles, resets page and preserves other URL state without top scrolling', () => {
  const v = view();
  expect(
    screen.getByRole('columnheader', { name: /Delegating since/ }),
  ).toHaveAttribute('aria-sort', 'ascending');
  fireEvent.click(screen.getByRole('button', { name: 'Delegating since' }));
  expect(nav.push).toHaveBeenLastCalledWith(
    '/en/dreps/drep1example/delegators?page=1&sort=epoch&order=desc&network=preview',
    { scroll: false },
  );
  nav.params = 'page=1&sort=epoch&order=desc';
  rerenderView(v);
  expect(
    screen.getByRole('columnheader', { name: /Delegating since/ }),
  ).toHaveAttribute('aria-sort', 'descending');
  fireEvent.click(screen.getByRole('button', { name: 'Indexed voting power' }));
  expect(nav.push).toHaveBeenLastCalledWith(
    '/en/dreps/drep1example/delegators?page=1&sort=power&order=asc',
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

test('error takes precedence over cached rows, is never empty, and retries the exact query', () => {
  query.isDelegatorsError = true;
  view();
  expect(
    screen.getByText('We could not load the delegators'),
  ).toBeInTheDocument();
  expect(screen.queryByText('Nobody delegates to this DRep yet')).toBeNull();
  expect(screen.queryByRole('table')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(query.refetchDelegators).toHaveBeenCalledOnce();
});

test('a retry in flight is announced and repeat presses join it instead of restarting', () => {
  query.isDelegatorsError = true;
  query.isDelegatorsFetching = true;
  view();
  expect(screen.getByRole('status')).toHaveTextContent('Loading delegators…');
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(query.refetchDelegators).toHaveBeenCalledWith({
    cancelRefetch: false,
  });
});

test('loading and true empty are distinct; unknown count is never announced as zero', () => {
  query.Delegators = undefined;
  query.isDelegatorsLoading = true;
  const v = view();
  expect(screen.getByText('Loading delegators…')).toBeInTheDocument();
  expect(screen.queryByText('0 delegation records')).toBeNull();
  query.isDelegatorsLoading = false;
  query.Delegators = { ...response(), data: [], totalItems: 0, totalPages: 0 };
  rerenderView(v);
  expect(
    screen.getByText('Nobody delegates to this DRep yet'),
  ).toBeInTheDocument();
  expect(screen.queryByRole('navigation')).toBeNull();
});

test('pagination and browser history restore the view and move focus to the count only after the page loads', () => {
  const v = view();
  fireEvent.click(screen.getByRole('button', { name: 'Next' }));
  expect(nav.push).toHaveBeenLastCalledWith(
    '/en/dreps/drep1example/delegators?page=4&sort=epoch&order=asc&network=preview',
    { scroll: false },
  );
  nav.params = 'page=4&sort=epoch&order=asc';
  query.isDelegatorsLoading = true;
  query.Delegators = undefined;
  rerenderView(v);
  query.isDelegatorsLoading = false;
  query.Delegators = { ...response(), currentPage: 4 };
  rerenderView(v);
  expect(screen.getByText('75 delegation records')).toHaveFocus();
  nav.params = 'page=3&sort=epoch&order=asc';
  query.Delegators = response();
  rerenderView(v);
  expect(hook).toHaveBeenLastCalledWith('drep1example', 3, 24, 'epoch', 'asc');
  expect(screen.getByText('75 delegation records')).toHaveFocus();
});

test('out-of-range pages are not presented as no delegators', () => {
  query.Delegators = { ...response(), data: [], currentPage: 99 };
  nav.params = 'page=99';
  view();
  expect(
    screen.getByText('There are no records on this page'),
  ).toBeInTheDocument();
  expect(screen.queryByText('Nobody delegates to this DRep yet')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Go to first page' }));
  expect(nav.push).toHaveBeenLastCalledWith(
    '/en/dreps/drep1example/delegators?page=1&sort=power&order=desc',
    { scroll: false },
  );
});

test('missing and future epochs never become 0 or negative duration; null amount is not zero', () => {
  query.Delegators = {
    ...response(),
    data: [
      { stakeAddress: null, delegationEpoch: null, votingPower: null },
      { stakeAddress: 'stake1future', delegationEpoch: 595, votingPower: '0' },
    ],
  };
  view();
  expect(screen.queryByText(/-1 epochs|Invalid Date|NaN/)).toBeNull();
  expect(screen.getAllByText('Not available').length).toBeGreaterThan(0);
  expect(screen.getAllByRole('img', { name: '₳\u00a00.00' })).toHaveLength(2);
  expect(screen.getAllByRole('link', { name: 'Voter page' })).toHaveLength(2);
});

test('keeps focus on the mounted sort header while a reordered server page loads', () => {
  const v = view();
  const heading = screen.getByRole('button', { name: 'Delegating since' });
  heading.focus();
  fireEvent.click(heading);
  nav.params = 'page=1&sort=epoch&order=desc';
  query.isDelegatorsLoading = true;
  query.Delegators = undefined;
  rerenderView(v);
  expect(heading).toHaveFocus();
  query.isDelegatorsLoading = false;
  query.Delegators = response();
  rerenderView(v);
  expect(heading).toHaveFocus();
});

test('mobile Select resets the page and can be found and operated by an agent', async () => {
  const { createAgent } = await import('@ui-sdk/react/agent');
  view();
  const agent = createAgent();
  const select = agent
    .snapshot()
    .find((item) => item.component === 'select' && item.label === 'Sort by');
  expect(select).toBeDefined();
  const selected = await agent.act({
    steps: [{ ref: 'Sort by', action: 'setValue', args: ['power-desc'] }],
  });
  expect(selected.ok).toBe(true);
  expect(nav.push).toHaveBeenLastCalledWith(
    '/en/dreps/drep1example/delegators?page=1&sort=power&order=desc&network=preview',
    { scroll: false },
  );
  nav.push.mockClear();

  const trigger = screen.getByRole('combobox', { name: 'Sort by' });
  trigger.focus();
  fireEvent.keyDown(trigger, { key: 'ArrowDown' });
  const option = await screen.findByRole('option', {
    name: 'Indexed power, high to low',
  });
  fireEvent.click(option);
  expect(nav.push).toHaveBeenLastCalledWith(
    '/en/dreps/drep1example/delegators?page=1&sort=power&order=desc&network=preview',
    { scroll: false },
  );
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
  expect(within(table).getAllByText('14. März 2026')[0]).toBeInTheDocument();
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

test('preserves the indexed decimal string in exact voting power', () => {
  query.Delegators!.data[0].votingPower = '45000000000.123456';
  view();
  expect(
    screen.getAllByRole('img', { name: '₳\u00a045,000,000,000.123456' }),
  ).toHaveLength(2);
});

test('wide share aliases Stake sorting and Epoch has its own duration cell', () => {
  view();
  const table = screen.getByRole('table');
  const share = within(table).getByRole('columnheader', {
    name: 'Share of voting power',
  });
  expect(share).toHaveClass('hidden', 'wide:table-cell');
  expect(
    within(table).getByRole('columnheader', { name: 'Epoch' }),
  ).toHaveClass('hidden', 'wide:table-cell');
  fireEvent.click(within(share).getByRole('button'));
  expect(nav.push).toHaveBeenLastCalledWith(
    expect.stringContaining('sort=power'),
    { scroll: false },
  );
  expect(
    table.querySelectorAll('tbody tr')[0].querySelectorAll('td')[4],
  ).toHaveTextContent('571 · 23 epochs');
});
