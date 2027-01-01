import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { beforeEach, expect, test, vi } from 'vitest';
import type { WalletPayment } from '@/components/analytics/earlyTreasury.types';
import { VoterEarlyPayments } from '@/components/voters/VoterEarlyPayments';
import { resetPreferences } from '@/lib/preferences/store';
import { getWalletEarlyPayments } from '@/services/requests/getWalletEarlyPayments';
import messages from '../../../messages/en.json';
import { reportLabel, walletPayment } from '../fixtures/earlyTreasury';
import { expectNoAxeViolations } from './ui/helpers';

vi.mock('@/services/requests/getWalletEarlyPayments', () => ({
  getWalletEarlyPayments: vi.fn(),
}));
const read = vi.mocked(getWalletEarlyPayments);
const address = 'stake1uxample';
const TITLE = 'Payments before governance';

const reserves = walletPayment({
  id: 'mir-reserves-285-round',
  pot: 'reserves',
  epoch: 285,
  firstPaidAt: '2021-08-19T21:44:51Z',
  lastPaidAt: '2021-08-20T08:00:00Z',
  paid: '300000000',
  purposeConfirmed: true,
  purpose: 'Incentivized Testnet rewards',
  sources: [{ url: 'https://example.org/itn', supports: 'The rewards' }],
});

beforeEach(() => {
  read.mockReset();
  resetPreferences();
});

function show() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <NextIntlClientProvider locale="en" messages={messages} timeZone="UTC">
        <VoterEarlyPayments address={address} />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

test('lists each payment with its date, epoch, amount, pot and confirmed purpose', async () => {
  read.mockResolvedValue({ payments: [walletPayment(), reserves] });
  const { container } = show();
  const table = await screen.findByRole('table', { name: TITLE });
  expect(read.mock.calls[0][0]).toBe(address);
  const [, newest, oldest] = within(table).getAllByRole('row');
  for (const text of [
    'May 27, 2022',
    '341',
    '5.25',
    'Treasury',
    'Purpose not confirmed',
  ])
    expect(newest).toHaveTextContent(text);
  for (const text of [
    'August 19, 2021',
    '– August 20, 2021',
    '285',
    '300',
    'Reserves',
    'Incentivized Testnet rewards',
  ])
    expect(oldest).toHaveTextContent(text);
  expect(
    within(oldest).getByRole('link', { name: /example\.org: The rewards/ }),
  ).toBeInTheDocument();
  expect(within(newest).queryByRole('link')).toBeNull();
  await expectNoAxeViolations(container);
});

test('says that these are rewards, and neither approved withdrawals nor impact', async () => {
  read.mockResolvedValue({ payments: [walletPayment()] });
  show();
  const section = await screen.findByRole('region', { name: TITLE });
  expect(section).toHaveTextContent(/paid to this address as rewards/);
  expect(section).toHaveTextContent(
    /not treasury withdrawals that DReps approved/,
  );
  expect(section).toHaveTextContent(/not part of .* impact figures/);
});

test('shows the report on October 2021 and no purpose of ours', async () => {
  read.mockResolvedValue({
    payments: [
      walletPayment({
        ...reportLabel,
        id: 'mir-reserves-298-transfer',
        pot: 'reserves',
        epoch: 298,
      }),
    ],
  });
  show();
  const table = await screen.findByRole('table', { name: TITLE });
  expect(table).toHaveTextContent('See the investigation report');
  expect(table).toHaveTextContent('Commissioned by Input Output');
  expect(table).not.toHaveTextContent('Purpose not confirmed');
});

test('marks a test payment', async () => {
  read.mockResolvedValue({
    payments: [
      walletPayment({
        id: 'mir-reserves-297-round',
        pot: 'reserves',
        test: true,
      }),
    ],
  });
  show();
  const table = await screen.findByRole('table', { name: TITLE });
  expect(within(table).getByText('Test')).toBeInTheDocument();
});

test('shows nothing while it loads or when the address has no payments', async () => {
  let answer!: (value: { payments: WalletPayment[] }) => void;
  read.mockReturnValue(new Promise((resolve) => (answer = resolve)));
  const { container } = show();
  expect(container).toBeEmptyDOMElement();
  await act(async () => answer({ payments: [] }));
  expect(container).toBeEmptyDOMElement();
});

test('says that it could not check, and tries again', async () => {
  read.mockRejectedValueOnce(new Error('503'));
  read.mockResolvedValueOnce({ payments: [walletPayment()] });
  show();
  const alert = await screen.findByRole('alert');
  expect(alert).toHaveTextContent('Could not check for payments');
  expect(screen.queryByRole('table')).toBeNull();
  fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
  expect(await screen.findByRole('table', { name: TITLE })).toBeInTheDocument();
  expect(screen.queryByRole('alert')).toBeNull();
});
