import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import en from '../../../messages/en.json';
import { DonationNaming } from '@/components/analytics/DonationNaming';
import type {
  TreasuryAnalytics,
  TreasuryDonation,
} from '@/components/analytics/treasury.types';
import { useAuth } from '@/context/authContext';
import { useWallet } from '@/context/globalContext';
import {
  getDonorNameChoices,
  getMyDonations,
  removeDonorName,
} from '@/services/requests/donorNames';
import type { SignInIntent } from '@/auth/sessionState';

vi.mock('@/context/authContext', () => ({ useAuth: vi.fn() }));
vi.mock('@/context/globalContext', () => ({ useWallet: vi.fn() }));
vi.mock('@/services/requests/donorNames', async (original) => ({
  ...(await original<typeof import('@/services/requests/donorNames')>()),
  getDonorNameChoices: vi.fn(),
  getMyDonations: vi.fn(),
  removeDonorName: vi.fn(),
}));

const stake =
  'stake_test1urtptgmm7aklz77xgjeydw9sgz8xa55mjy5a75df3e7dvsg87j9th';
const address = 'addr_test1qwzmxr'.padEnd(100, 'x') + '23nq5';
const named = {
  text: 'Kijani Labs',
  kind: 'entity' as const,
  href: '/cardano-treasury-funded-entities/kijani-labs',
  method: 'signed_message' as const,
  provedAt: '2026-12-03T09:21:00Z',
  lastConfirmed: false,
};
const donation = (name: typeof named | null): TreasuryDonation =>
  ({
    reference: 'a'.repeat(64),
    transaction: 'a'.repeat(64),
    kind: 'donation',
    amount: '2400000000',
    epoch: 659,
    occurredAt: '2026-10-03T10:00:00Z',
    depositKind: null,
    wallets: [
      {
        address,
        additionalAddressCount: 0,
        stakeAddress: stake,
        name,
        cannotCarryName: null,
      },
      {
        address: 'addr_test1other'.padEnd(100, 'y'),
        additionalAddressCount: 0,
        stakeAddress: 'stake_test1other',
        name: null,
        cannotCarryName: null,
      },
    ],
  }) as unknown as TreasuryDonation;

let client: QueryClient;
let pendingIntent: SignInIntent | null;
const takeIntent = vi.fn(() => {
  const intent = pendingIntent;
  pendingIntent = null;
  return intent;
});
function auth(signedIn: boolean) {
  vi.mocked(useAuth).mockReturnValue({
    isAuthenticated: signedIn,
    accountInfo: signedIn ? { stakeKeyBech32: stake } : null,
    walletApi: undefined,
    requestSignIn: vi.fn(),
    pendingIntent,
    takeIntent,
  } as unknown as ReturnType<typeof useAuth>);
}
function table(rows: TreasuryDonation[]) {
  return render(
    <QueryClientProvider client={client}>
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <DonationNaming rows={rows} />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}
beforeEach(() => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  pendingIntent = null;
  vi.mocked(useWallet).mockReturnValue({
    disconnectWallet: vi.fn(),
  } as unknown as ReturnType<typeof useWallet>);
  vi.mocked(getDonorNameChoices).mockResolvedValue([]);
  vi.mocked(getMyDonations).mockResolvedValue([]);
  vi.mocked(removeDonorName).mockResolvedValue(undefined);
  auth(false);
});
afterEach(() => vi.clearAllMocks());

test('keyboard only: "Is this yours?" opens the dialog, Escape cancels, focus returns to the link', async () => {
  table([donation(null)]);
  const link = screen.getAllByRole('button', {
    name: 'Is one of these yours?',
  })[0];
  link.focus();
  fireEvent.click(link);
  expect(
    await screen.findByRole('heading', { name: 'Sign in to add your name' }),
  ).toBeVisible();
  expect(screen.getByRole('dialog')).toContainElement(
    document.activeElement as HTMLElement,
  );
  fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  await waitFor(() => expect(link).toHaveFocus());
});

test('after signing in from the dialog, the same donation reopens once', async () => {
  pendingIntent = { kind: 'name-donation', reference: 'a'.repeat(64) };
  auth(true);
  const view = table([donation(null)]);
  expect(
    await screen.findByRole('heading', {
      name: 'This wallet did not pay this donation',
    }),
  ).toBeVisible();
  fireEvent.click(screen.getAllByRole('button', { name: 'Close' }).at(-1)!);
  expect(takeIntent).toHaveBeenCalledWith('name-donation');
  auth(true);
  view.rerender(
    <QueryClientProvider client={client}>
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <DonationNaming rows={[donation(null)]} />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
});

test('Manage your name: one confirmation, no signature, then the name is gone from the card', async () => {
  auth(true);
  const row = donation(named);
  client.setQueryData(['analytics', 'treasury', 'preview', 1, 2], {
    donations: { data: { series: [], rows: [row] } },
  } as unknown as TreasuryAnalytics);
  const invalidate = vi.spyOn(client, 'invalidateQueries');
  table([row]);
  fireEvent.click(
    screen.getAllByRole('button', { name: 'Manage your name' })[0],
  );
  expect(
    await screen.findByRole('heading', { name: 'Remove your name?' }),
  ).toBeVisible();
  expect(screen.getByRole('dialog')).toHaveTextContent(
    'Kijani Labs leaves this donation at once.',
  );
  expect(screen.getByRole('dialog')).toHaveTextContent('addr_test1qw…23nq5');
  fireEvent.click(screen.getByRole('button', { name: 'Remove name' }));
  expect(
    await screen.findByRole('heading', { name: 'Your name was removed' }),
  ).toBeVisible();
  expect(removeDonorName).toHaveBeenCalledExactlyOnceWith('a'.repeat(64));
  expect(
    client.getQueryData<TreasuryAnalytics>([
      'analytics',
      'treasury',
      'preview',
      1,
      2,
    ])?.donations.data?.rows[0].wallets[0].name,
  ).toBeNull();
  expect(invalidate).toHaveBeenCalledWith({ queryKey: ['donor-names'] });
  fireEvent.click(screen.getByRole('button', { name: 'Done' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
});

test('a removal that fails says nothing was changed and keeps the name', async () => {
  auth(true);
  vi.mocked(removeDonorName).mockRejectedValue(new Error('503'));
  table([donation(named)]);
  fireEvent.click(
    screen.getAllByRole('button', { name: 'Manage your name' })[0],
  );
  fireEvent.click(await screen.findByRole('button', { name: 'Remove name' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'The name could not be removed. Nothing was changed.',
  );
  expect(
    screen.getByRole('heading', { name: 'Remove your name?' }),
  ).toBeVisible();
});
