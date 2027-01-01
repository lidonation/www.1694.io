import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import { createAgent } from '@ui-sdk/react/agent';
import en from '../../../messages/en.json';
import { treasuryFixture } from '../fixtures/treasury';
import { TreasuryAnalytics } from '@/components/analytics/TreasuryAnalytics';
import { useTreasuryAnalytics } from '@/hooks/useTreasuryAnalytics';
import { expectNoAxeViolations, expectUniqueRegionNames } from './ui/helpers';

vi.mock('next/navigation', async (original) => ({
  ...(await original<typeof import('next/navigation')>()),
  usePathname: () => '/en/analytics',
  useParams: () => ({ locale: 'en' }),
  useSearchParams: () => new URLSearchParams(window.location.search),
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock('@/hooks/useTreasuryAnalytics', () => ({
  useTreasuryAnalytics: vi.fn(),
}));
const retry = vi.fn();
function page(data = treasuryFixture(), query = 'from=670&to=671') {
  window.history.replaceState(null, '', `/en/analytics?${query}`);
  vi.mocked(useTreasuryAnalytics).mockReturnValue({
    data,
    isLoading: false,
    isError: false,
    isFetching: false,
    refetch: retry,
  } as unknown as ReturnType<typeof useTreasuryAnalytics>);
  return render(
    <NextIntlClientProvider
      locale="en"
      messages={en}
      timeZone="UTC"
      now={new Date('2026-12-02T12:30:00Z')}
    >
      <TreasuryAnalytics />
    </NextIntlClientProvider>,
  );
}
beforeEach(() => retry.mockClear());
test('nine cards, four response figures, six definitions and no sample badge', async () => {
  const { container } = page();
  expect(container.querySelectorAll('[data-chart-card]')).toHaveLength(9);
  expect(
    container.querySelectorAll('[aria-labelledby=analytics-figures] dl > div'),
  ).toHaveLength(4);
  expect(
    container.querySelectorAll(
      '[aria-labelledby=analytics-definitions] dl > div',
    ),
  ).toHaveLength(6);
  expect(screen.queryByText('Sample data')).not.toBeInTheDocument();
  expect(screen.getAllByText('Derived')).not.toHaveLength(0);
  expect(
    within(screen.getByRole('region', { name: 'Deposits held' })).getByText(
      /Deposits are returned to their owners/,
    ),
  ).toBeInTheDocument();
  const group = screen.getByRole('region', {
    name: 'Withdrawals by recipient',
  });
  expect(
    within(group).getByRole('link', { name: 'Input Output' }),
  ).toHaveAttribute(
    'href',
    '/en/cardano-treasury-funded-entities/input-output',
  );
  // An administrator is never a recipient row; shared and unlinked are plain text.
  expect(
    within(group).queryByRole('link', { name: 'Intersect' }),
  ).not.toBeInTheDocument();
  expect(
    within(group).getByText('Shared between entities'),
  ).toBeInTheDocument();
  expect(
    within(group).queryByRole('link', { name: 'No recipient linked' }),
  ).not.toBeInTheDocument();
  await expectNoAxeViolations(
    container.querySelector('[aria-labelledby=analytics-charts]')!,
  );
});
test('one source down retains nine cards and source-specific unavailable figures', () => {
  const data = treasuryFixture();
  data.pots = { ...data.pots, status: 'unavailable', data: null };
  const { container } = page(data);
  expect(container.querySelectorAll('[data-chart-card]')).toHaveLength(9);
  const figures = container.querySelectorAll(
    '[aria-labelledby=analytics-figures] dl > div',
  );
  expect(figures[0]).toHaveTextContent('—');
  expect(figures[1]).toHaveTextContent('—');
  expect(figures[2]).toHaveTextContent('₳ 4');
  expect(figures[3]).toHaveTextContent('₳ 4');
  fireEvent.click(screen.getAllByRole('button', { name: 'Try again' })[0]);
  expect(retry).toHaveBeenCalled();
});
test('indexed donations show a partial subtotal without claiming deposit coverage', () => {
  const data = treasuryFixture();
  data.donations = {
    ...data.donations,
    status: 'partial',
    reasons: ['donation_history_unverified'],
  };
  page(data);
  expect(
    screen.getByText('Recorded donations (partial)').parentElement,
  ).toHaveTextContent('₳ 4');
  const card = screen.getByRole('region', {
    name: 'Donations to the treasury',
  });
  expect(card).toHaveTextContent('unreturned deposits are not included');
  expect(card).not.toHaveTextContent('was donated in the period');
});
test('tables expose grouped wallets, names, unreturned deposits and the naming entry', async () => {
  const { container } = page(treasuryFixture(), 'from=670&to=671&view=table');
  expect(container.querySelectorAll('[data-chart-svg]')).toHaveLength(0);
  const donation = screen.getByRole('region', {
    name: 'Donations to the treasury',
  });
  const table = within(donation).getByRole('table');
  expect(
    within(table)
      .getAllByRole('columnheader')
      .map((n) => n.textContent),
  ).toEqual(['Transaction', 'Paid from', 'Amount']);
  expect(within(table).getByText('Deposit not returned')).toBeInTheDocument();
  expect(within(table).getByText('Mwangaza Governance')).toBeInTheDocument();
  expect(within(table).getByText('addr_test_script')).toBeInTheDocument();
  expect(
    within(table).getByText('+ 2 more addresses of this wallet'),
  ).toBeInTheDocument();
  expect(within(donation).getAllByText(en.donorLine.explanation)).toHaveLength(
    1,
  );
  expect(
    within(donation).getAllByRole('button', {
      name: /^Is (this|one of these) yours\?$/,
    }).length,
  ).toBeGreaterThan(0);
  expect(
    within(donation).queryByRole('button', { name: /your name/ }),
  ).not.toBeInTheDocument();
  await expectNoAxeViolations(donation);
});
test('running total uses a stepped path and independent paired plots', () => {
  const { container } = page();
  const withdrawal = container.querySelector('#treasury-withdrawals')!;
  expect(withdrawal.querySelectorAll('[data-chart-svg]')).toHaveLength(2);
  expect(withdrawal.querySelector('[data-line]')).toHaveAttribute(
    'd',
    expect.stringContaining('H'),
  );
  expect(
    container
      .querySelector('#treasury-flow')!
      .querySelectorAll('[data-chart-svg]'),
  ).toHaveLength(2);
});
test('agent can open a card definition by its accessible name', async () => {
  page();
  const agent = createAgent();
  await act(async () => {
    await agent.act({
      steps: [{ ref: 'About Treasury balance', action: 'press' }],
    });
  });
  expect(await screen.findByRole('dialog')).toHaveTextContent('treasury');
});
test('partial withdrawals neither mix a partial count with an unavailable total nor repeat the notice', () => {
  const data = treasuryFixture();
  data.withdrawals = {
    ...data.withdrawals,
    status: 'partial',
    reasons: ['Epoch 670 is missing'],
  };
  page(data);
  const card = screen.getByRole('region', { name: 'Withdrawals enacted' });
  expect(card).toHaveTextContent('— withdrawals were enacted');
  expect(
    within(card).getAllByText(/These figures are incomplete/),
  ).toHaveLength(1);
});
test('the NCL links only to an http(s) action and shows a formatted read date', () => {
  const data = treasuryFixture();
  page(data);
  const card = () =>
    screen.getByRole('region', {
      name: 'Withdrawn against the Net Change Limit',
    });
  expect(within(card()).getByRole('link')).toHaveAttribute(
    'href',
    data.netChangeLimit.data!.url,
  );
  expect(card()).toHaveTextContent('Read on November 21, 2026.');
  cleanup();
  data.netChangeLimit.data!.url = 'javascript:alert(1)';
  page(data);
  expect(within(card()).queryByRole('link')).not.toBeInTheDocument();
});
test('malformed amounts render as unavailable instead of breaking the tab', () => {
  const data = treasuryFixture();
  data.byRecipient.data!.recipients[0].amount = '1.5';
  data.withdrawals.data!.requested.amount = 'oops';
  data.netChangeLimit.data!.amount = '';
  const { container } = page(data);
  expect(container.querySelectorAll('[data-chart-card]')).toHaveLength(9);
});
test('table view keeps every chart and table region name unique', () => {
  const { container } = page(treasuryFixture(), 'from=670&to=671&view=table');
  expectUniqueRegionNames(container);
});
test('the flow card links to the payments before governance', () => {
  page();
  expect(
    screen.getByRole('link', { name: 'See the payments before governance' }),
  ).toHaveAttribute('href', '/en/analytics/treasury-before-governance');
});

type OutPoint = NonNullable<
  ReturnType<typeof treasuryFixture>['out']['data']
>[number];
/** `amounts` is lovelace by epoch: governance withdrawals, then before governance. */
function outPage(
  [from, to]: [number, number],
  amounts: Record<number, [string, string]>,
  view = 'chart',
) {
  const data = treasuryFixture();
  data.period = { ...data.period, from, to, requestedTo: to };
  data.out.data = Object.entries(amounts).map(
    ([epoch, [paid, legacyTreasuryRewards]]): OutPoint => ({
      epoch: Number(epoch),
      paid,
      unpaid: '0',
      legacyTreasuryRewards,
      enacted: null,
    }),
  );
  data.income.data = data.income.data!.map((point, i) => ({
    ...point,
    epoch: from + i,
  }));
  page(data, `from=${from}&to=${to}&view=${view}`);
  const card = screen.getByRole('region', { name: 'Money in and out' });
  const plots = card.querySelectorAll('[data-chart-svg]');
  return { card, out: plots[plots.length - 1] };
}
const barsAt = (plot: Element, epoch: number) =>
  [...plot.querySelectorAll(`[data-bar-from="${epoch}"] [data-chart-bar]`)].map(
    (bar) => ({
      series: bar.getAttribute('data-series'),
      striped: bar.hasAttribute('data-striped'),
      drawn: Number(bar.getAttribute('height')) > 0,
    }),
  );
const ACROSS: Record<number, [string, string]> = {
  495: ['0', '102140000000000'],
  575: ['414873507000000', '0'],
};
test('epoch 495 draws the payment before governance and no withdrawal', () => {
  const { card, out } = outPage([495, 496], {
    495: ACROSS[495],
    496: ['0', '0'],
  });
  expect(barsAt(out, 495)).toEqual([
    { series: '0', striped: false, drawn: false },
    { series: '1', striped: true, drawn: true },
  ]);
  const group = within(card).getByRole('group', { name: 'Out' });
  fireEvent.keyDown(group, { key: 'Home' });
  expect(within(card).getAllByTestId('chart-reading')[1]).toHaveTextContent(
    'Governance withdrawals paid: ₳ 0.00 · Paid before governance: ₳ 102,140,000.00',
  );
  expect(card).toHaveTextContent(
    '₳ 102.14M was paid from the treasury before governance.',
  );
  expect(card).not.toHaveTextContent('was paid in governance withdrawals');
});
test('a period across the Chang upgrade names both amounts, never their sum', () => {
  const { card, out } = outPage([440, 630], ACROSS);
  expect(card).toHaveTextContent(
    'donations are read from the ledger. ₳ 414.87M was paid in governance withdrawals. ₳ 102.14M was paid from the treasury before governance.',
  );
  expect(card).not.toHaveTextContent('517.01M');
  expect(barsAt(out, 575)).toEqual([
    { series: '0', striped: false, drawn: true },
    { series: '1', striped: true, drawn: false },
  ]);
  expect(out.querySelector('[data-marker]')).toHaveTextContent(
    'Chang upgrade, September 1, 2024',
  );
  expect(
    within(card).getByRole('group', { name: 'Out' }),
  ).toHaveAccessibleDescription(/Chang upgrade, September 1, 2024/);
  const legend = [...card.querySelectorAll('[data-legend]')].at(-1)!;
  expect(legend).toHaveTextContent('Governance withdrawals paid');
  expect(legend).toHaveTextContent('Paid before governance');
});
test('a period with only withdrawals draws one series and names one amount', () => {
  const { card, out } = outPage([670, 671], {
    670: ['1000000', '0'],
    671: ['1000000', '0'],
  });
  expect(barsAt(out, 670)).toEqual([
    { series: '0', striped: false, drawn: true },
  ]);
  expect(out.querySelector('[data-marker]')).toBeNull();
  expect(card.querySelectorAll('[data-legend]')).toHaveLength(1);
  expect(card).toHaveTextContent('₳ 2 was paid in governance withdrawals.');
  expect(card).not.toHaveTextContent('Paid before governance');
  expect(card).not.toHaveTextContent('from the treasury before governance');
});
test('a period without payments says so, and unknown amounts are not zero', () => {
  const none = outPage([600, 601], { 600: ['0', '0'], 601: ['0', '0'] });
  expect(none.card).toHaveTextContent('Nothing was paid out.');
  cleanup();
  const data = treasuryFixture();
  data.out = { ...data.out, status: 'partial' };
  page(data);
  const card = screen.getByRole('region', { name: 'Money in and out' });
  expect(card).toHaveTextContent('The amount paid out is unavailable.');
  expect(card).not.toHaveTextContent('Nothing was paid out');
});
test('the Out table has the same series and figures as the chart', () => {
  const { card } = outPage([440, 630], ACROSS, 'table');
  const table = within(card).getByRole('table', { name: 'Out' });
  expect(
    within(table)
      .getAllByRole('columnheader')
      .map((header) => header.textContent),
  ).toEqual([
    'Epoch',
    'Ended',
    'Governance withdrawals paid',
    'Paid before governance',
  ]);
  expect(within(table).getByRole('row', { name: /^495/ })).toHaveTextContent(
    '₳ 0.00₳ 102,140,000.00',
  );
  expect(within(table).getByRole('row', { name: /^575/ })).toHaveTextContent(
    '₳ 414,873,507.00₳ 0.00',
  );
  expect(
    within(card).getByRole('table', { name: 'Not paid' }),
  ).toBeInTheDocument();
});
