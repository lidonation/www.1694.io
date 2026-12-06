import { fireEvent, render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { expect, test, vi } from 'vitest';
import en from '../../../messages/en.json';
import { DonationRows } from '@/components/analytics/DonationRows';
import { treasuryFixture } from '../fixtures/treasury';
import type { DonationRowsProps } from '@/components/analytics/donor.types';
import { expectNoAxeViolations } from './ui/helpers';
function table(props: Partial<DonationRowsProps> = {}) {
  return render(
    <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
      <DonationRows rows={treasuryFixture().donations.data!.rows} {...props} />
    </NextIntlClientProvider>,
  );
}
test('three columns pair transaction date/epoch, wallet lines and whole ada, with one explanation', async () => {
  const { container } = table();
  const desktop = screen.getByRole('table');
  expect(
    within(desktop)
      .getAllByRole('columnheader')
      .map((n) => n.textContent),
  ).toEqual(['Transaction', 'Paid from', 'Amount']);
  expect(within(desktop).getAllByText('Epoch 670')[0]).toBeInTheDocument();
  expect(within(desktop).getAllByText(/December.*2026/)[0]).toBeInTheDocument();
  const hash = treasuryFixture().donations.data!.rows[0].transaction;
  const shortened = `${hash.slice(0, 12)}…${hash.slice(-8)}`;
  expect(
    within(desktop).getByRole('link', { name: new RegExp(shortened) }),
  ).toHaveAttribute('href', expect.stringContaining(hash));
  expect(screen.getAllByText(en.donorLine.explanation)).toHaveLength(1);
  expect(
    screen.queryByRole('button', { name: /Is.*yours/ }),
  ).not.toBeInTheDocument();
  await expectNoAxeViolations(container);
});
test('two wallets get two donor lines, not the flat legacy addresses, and one wired plural claim action per presentation', () => {
  const row = treasuryFixture().donations.data!.rows[0];
  row.kind = 'donation';
  const wallet = {
    address: 'addr_test_first',
    stakeAddress: 'stake_test_first',
    additionalAddressCount: 0,
    name: null,
    cannotCarryName: null,
  };
  row.wallets = [
    wallet,
    {
      ...wallet,
      address: 'addr_test_second',
      stakeAddress: 'stake_test_second',
    },
  ];
  const onClaim = vi.fn();
  table({ rows: [row], onClaim });
  const desktop = screen.getByRole('table');
  expect(desktop.querySelectorAll('[data-donor-line]')).toHaveLength(2);
  expect(
    within(desktop).getAllByRole('button', { name: 'Is one of these yours?' }),
  ).toHaveLength(1);
  fireEvent.click(
    within(desktop).getByRole('button', { name: 'Is one of these yours?' }),
  );
  expect(onClaim).toHaveBeenCalledWith(row);
  expect(
    within(desktop).queryByText('addr_test_payer'),
  ).not.toBeInTheDocument();
});
test('only an eligible unnamed wallet can offer a claim; one wallet uses the singular', () => {
  const row = treasuryFixture().donations.data!.rows[0];
  row.kind = 'donation';
  const wallet = {
    address: 'addr_test_first',
    stakeAddress: 'stake_test_first',
    additionalAddressCount: 0,
    name: null,
    cannotCarryName: null,
  };
  row.wallets = [wallet];
  const view = table({ rows: [row], onClaim: vi.fn() });
  expect(
    within(screen.getByRole('table')).getByRole('button', {
      name: 'Is this yours?',
    }),
  ).toBeInTheDocument();
  view.unmount();
  table({
    rows: [{ ...row, wallets: [{ ...wallet, cannotCarryName: 'script' }] }],
    onClaim: vi.fn(),
  });
  expect(
    screen.queryByRole('button', { name: /Is.*yours/ }),
  ).not.toBeInTheDocument();
});
test('whole ada formatting does not lose large integer precision', () => {
  const row = treasuryFixture().donations.data!.rows[0];
  table({ rows: [{ ...row, amount: '900719925474099312345678' }] });
  expect(
    within(screen.getByRole('table')).getByText('₳ 900,719,925,474,099,312'),
  ).toBeInTheDocument();
});
test('preview preserves the show-all control and deposit rows ignore stale paying addresses', () => {
  const first = treasuryFixture().donations.data!.rows[0];
  const rows = Array.from({ length: 8 }, (_, i) => ({
    ...first,
    reference: `row-${i}`,
  }));
  table({ rows });
  expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(7);
  const showAll = screen.getByRole('button', { name: /Show.*8/ });
  showAll.focus();
  fireEvent.click(showAll);
  const renderedRows = within(screen.getByRole('table')).getAllByRole('row');
  expect(renderedRows).toHaveLength(9);
  expect(within(renderedRows[7]).getByRole('link')).toHaveFocus();
  expect(
    screen.queryByRole('button', { name: /Copy address/ }),
  ).not.toBeInTheDocument();
});

test('unreturned deposits identify their action or pool in the transaction column', () => {
  const first = treasuryFixture().donations.data!.rows[0];
  const action = `${first.transaction}#2`;
  const pool = 'pool1example';
  table({
    rows: [
      { ...first, reference: action, depositKind: 'proposal_deposit' },
      { ...first, reference: pool, depositKind: 'pool_deposit' },
    ],
  });
  const [, actionRow, poolRow] = within(screen.getByRole('table')).getAllByRole(
    'row',
  );
  expect(within(actionRow).getAllByRole('cell')[0]).toHaveTextContent(
    `Governance action: ${action}`,
  );
  expect(within(poolRow).getAllByRole('cell')[0]).toHaveTextContent(
    `Stake pool: ${pool}`,
  );
});

test('an unreadable transaction date says so without an invalid machine-readable time', () => {
  const row = treasuryFixture().donations.data!.rows[0];
  const { container } = table({ rows: [{ ...row, occurredAt: 'not-a-date' }] });
  expect(
    within(screen.getByRole('table')).getByText('Date unknown'),
  ).toBeInTheDocument();
  expect(container.querySelector('time[datetime="not-a-date"]')).toBeNull();
});
