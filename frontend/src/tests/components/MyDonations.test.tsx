import { fireEvent, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, expect, test, vi } from 'vitest';
import { MyDonations } from '@/components/analytics/MyDonations';
import type { MyDonation } from '@/services/requests/donorNames';
import { renderUi } from './ui/helpers';

const mocks = vi.hoisted(() => ({
  signedIn: true,
  generation: 1,
  mine: vi.fn(),
  signIn: vi.fn(),
  disconnect: vi.fn(),
  remove: vi.fn(),
  challenge: vi.fn(),
}));
vi.mock('@/context/authContext', () => ({
  useAuth: () => ({
    isAuthenticated: mocks.signedIn,
    accountInfo: { stakeKeyBech32: 'stake_test1fixture' },
    requestSignIn: mocks.signIn,
  }),
}));
vi.mock('@/auth/sessionState', () => ({
  sessionGeneration: () => mocks.generation,
}));
vi.mock('@/context/globalContext', () => ({
  useWallet: () => ({ disconnectWallet: mocks.disconnect }),
}));
vi.mock('@/navigation', () => ({ Link: 'a' }));
vi.mock('@/services/requests/donorNames', async (original) => ({
  ...(await original<object>()),
  getMyDonations: mocks.mine,
  removeDonorName: mocks.remove,
  requestDonorChallenge: mocks.challenge,
}));
const name = {
  source: { drepProfileId: 7 },
  name: 'Ada of Test',
  id: 'drep_fixture',
  href: '/dreps/drep_fixture',
};
const donation: MyDonation = {
  reference: 'first',
  transaction: 'transaction-one',
  amount: '123000000',
  date: '2025-01-05T00:00:00Z',
  epoch: 202,
  otherWallets: 1,
  state: 'named',
  name,
  provedAt: '2025-02-01T00:00:00Z',
  method: 'signed_message_offline',
};
const old: MyDonation = {
  ...donation,
  reference: 'second',
  transaction: 'transaction-two',
  state: 'last_confirmed',
};
const unnamed: MyDonation = {
  ...donation,
  reference: 'third',
  transaction: 'transaction-three',
  state: 'no_name',
  name: null,
  provedAt: null,
  method: null,
};
function setup() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return renderUi(
    <QueryClientProvider client={client}>
      <MyDonations />
    </QueryClientProvider>,
  );
}
beforeEach(() => {
  vi.resetAllMocks();
  mocks.signedIn = true;
  mocks.generation = 1;
});
test('offers sign-in without requesting private donations', () => {
  mocks.signedIn = false;
  setup();
  expect(screen.getByText('Sign in to see your donations')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
  expect(mocks.signIn).toHaveBeenCalledOnce();
  expect(mocks.mine).not.toHaveBeenCalled();
});
test('an empty wallet can sign out to switch', async () => {
  mocks.mine.mockResolvedValue([]);
  setup();
  expect(
    await screen.findByText('No donation was paid from this wallet'),
  ).toBeVisible();
  fireEvent.click(
    screen.getByRole('button', { name: 'Sign out / switch wallet' }),
  );
  expect(mocks.disconnect).toHaveBeenCalledOnce();
});
test('lists all states with one h1, a name link, proof details and donation-specific controls', async () => {
  mocks.mine.mockResolvedValue([donation, old, unnamed]);
  setup();
  const [named, expired, none] = await screen.findAllByRole('article');
  expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
  expect(screen.getByText('stake_test1fixture')).toBeVisible();
  expect(within(named).getByRole('link', { name: name.name })).toHaveAttribute(
    'href',
    name.href,
  );
  expect(within(named).getByText(/Signed message \(offline\)/)).toBeVisible();
  expect(
    within(named).getByText('Your name shows beside your wallet only'),
  ).toBeVisible();
  expect(
    within(named).getByRole('button', { name: /Remove name.*transaction-one/ }),
  ).toBeVisible();
  expect(within(expired).getByText(/Last confirmed/)).toBeVisible();
  expect(
    within(expired).getByRole('button', {
      name: /Prove again.*transaction-two/,
    }),
  ).toBeVisible();
  expect(within(none).getByText('No name')).toBeVisible();
  expect(
    within(none).getByRole('button', {
      name: /Add your name.*-three/,
    }),
  ).toBeVisible();
});
test('removing a name changes that card without waiting for a refetch', async () => {
  mocks.mine
    .mockResolvedValueOnce([donation])
    .mockImplementation(() => new Promise(() => {}));
  mocks.remove.mockResolvedValue(undefined);
  setup();
  fireEvent.click(
    await screen.findByRole('button', { name: /Remove name.*transaction-one/ }),
  );
  const dialog = await screen.findByRole('dialog');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Remove name' }));
  fireEvent.click(await within(dialog).findByRole('button', { name: 'Done' }));
  expect(mocks.remove).toHaveBeenCalledWith(donation.reference);
  expect(await screen.findByText('No name')).toBeVisible();
  expect(
    screen.queryByRole('link', { name: name.name }),
  ).not.toBeInTheDocument();
  expect(
    screen.getByRole('button', { name: /Add your name.*transaction-one/ }),
  ).toHaveFocus();
});

test('proves only the existing name for the selected donation and opens the signed message', async () => {
  mocks.mine.mockResolvedValue([old]);
  mocks.challenge.mockResolvedValue({
    challengeId: 'fixture',
    stakeAddress: 'stake_test1fixture',
    networkId: 0,
    message: 'A new proof for Ada of Test',
    dataHex: 'abc',
    issuedAt: '2025-02-01T00:00:00Z',
    expiresAt: '2099-01-01T00:00:00Z',
    replacements: [old],
  });
  setup();
  fireEvent.click(
    await screen.findByRole('button', { name: /Prove again.*transaction-two/ }),
  );
  expect(mocks.challenge).toHaveBeenCalledWith({
    source: name.source,
    donations: [old.reference],
  });
  const dialog = await screen.findByRole('dialog');
  expect(within(dialog).getByText('A new proof for Ada of Test')).toBeVisible();
  expect(within(dialog).queryByRole('radio')).toBeNull();
  expect(mocks.mine).toHaveBeenCalledOnce();
});

test('a failed read says so and retries in place', async () => {
  mocks.mine.mockRejectedValueOnce(new Error('offline'));
  mocks.mine.mockResolvedValueOnce([unnamed]);
  setup();
  expect(screen.getByRole('status')).toHaveTextContent(
    'Loading your donations…',
  );
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'We could not load your donations.',
  );
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(
    await screen.findByRole('button', {
      name: /^Add your name/,
    }),
  ).toBeVisible();
  expect(mocks.mine).toHaveBeenCalledTimes(2);
});

test('a challenge for a different name refreshes the list instead of opening the signed message', async () => {
  mocks.mine.mockResolvedValue([old]);
  mocks.challenge.mockResolvedValue({
    challengeId: 'fixture',
    stakeAddress: 'stake_test1fixture',
    networkId: 0,
    message: 'A new proof for another name',
    dataHex: 'abc',
    issuedAt: '2025-02-01T00:00:00Z',
    expiresAt: '2099-01-01T00:00:00Z',
    replacements: [{ ...old, name: { ...name, source: { drepProfileId: 8 } } }],
  });
  setup();
  fireEvent.click(
    await screen.findByRole('button', { name: /Prove again.*transaction-two/ }),
  );
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'We could not prepare the signed message. Try again.',
  );
  expect(screen.queryByRole('dialog')).toBeNull();
  await vi.waitFor(() => expect(mocks.mine).toHaveBeenCalledTimes(2));
});
