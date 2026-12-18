import { getRoleMenuState, endRoleSignIn } from '@/components/roles/roleMenu';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { createAgent } from '@ui-sdk/react/agent';
import { beforeEach, expect, test, vi } from 'vitest';
import messages from '../../../messages/en.json';
import { addressHexToBech32 } from '@/lib/cardano/address';
import { AuthMethod } from '../../../types/auth';
import type {
  AuthResult,
  WalletConnectOptions,
  WalletAuthOutcome,
} from '../../../types/auth';
import { SignedInNotice } from '@/components/organisms/SignedInNotice';
import { UserLoginModal } from '@/components/organisms/UserLoginModal';
const mocks = vi.hoisted(() => ({
  connect: vi.fn(),
  get: vi.fn(),
  post: vi.fn(),
}));
vi.mock('@/services/axiosInstance', () => ({
  default: { get: mocks.get, post: mocks.post },
}));
vi.mock('@/services/requests/cardanoSignerChallenge', () => ({
  cardanoSignerChallenge: vi.fn(),
}));
vi.mock('@/context/globalContext', () => ({
  useWallet: () => ({ connectWallet: mocks.connect, wallet: {} }),
}));
vi.mock('@/constants', () => ({ CONFIGURED_NETWORK_ID: 1 }));
vi.mock('@/context/globalNotificationContext', () => ({
  useGlobalNotifications: () => ({ addErrorAlert: vi.fn() }),
}));

test.each(['delegator', 'stakeholder', 'keyholder', 'drep'] as const)(
  'CardanoSigner preserves the selected %s role',
  async (role) => {
    mount({ roleFirst: role });
    fireEvent.click(await screen.findByRole('tab', { name: 'CardanoSigner' }));
    expect(screen.queryByLabelText('Stake address')).not.toBeInTheDocument();
    fireEvent.click(
      await screen.findByRole('button', {
        name: messages.roleSignIn.title[role],
      }),
    );
    expect(getRoleMenuState().signingIn).toBe(
      role === 'delegator' ? 'stakeholder' : role,
    );
    endRoleSignIn();
  },
);

function mount(props = {}) {
  return render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <UserLoginModal {...props} />
    </NextIntlClientProvider>,
  );
}
beforeEach(() => {
  vi.resetAllMocks();
  endRoleSignIn();
  window.cardano = {
    eternl: {
      name: 'Eternl',
      icon: 'data:image/png;base64,AA==',
      supportedExtensions: [{ cip: 95 }],
    },
    nami: { name: 'Nami', icon: 'x', supportedExtensions: [] },
  } as unknown as typeof window.cardano;
});
test('one named modal lists only governance wallets and exposes labelled SDK controls', async () => {
  const agent = createAgent();
  mount();
  expect(await screen.findByRole('button', { name: 'Eternl' })).toBeVisible();
  expect(
    screen.queryByRole('button', { name: 'Nami' }),
  ).not.toBeInTheDocument();
  expect(screen.getAllByRole('dialog')).toHaveLength(1);
  expect(screen.getByRole('dialog')).toHaveAccessibleName('Sign in to 1694.io');
  const heading = screen.getByRole('heading', { name: 'Sign in to 1694.io' });
  expect(heading.parentElement).toContainElement(screen.getByText('Mainnet'));
  expect(screen.queryByText('This site shows')).not.toBeInTheDocument();
  await waitFor(() =>
    expect(
      screen.getByRole('heading', { name: 'Sign in to 1694.io' }),
    ).toHaveFocus(),
  );
  const controls = agent
    .snapshot()
    .filter((entry) => !entry.offPage && entry.component !== 'more');
  controls.forEach((entry) =>
    expect(entry.label, `${entry.component} missing label`).toBeTruthy(),
  );
  expect(controls.map((entry) => entry.label)).toContain('Eternl');
  const remember = screen.getByRole('checkbox', {
    name: 'Keep me signed in on this device for two weeks',
  });
  expect(remember).not.toBeChecked();
  fireEvent.click(remember);
  expect(remember).toBeChecked();
});
test('no-wallet recovery offers reload and file login within the same modal', async () => {
  window.cardano = {};
  mount();
  expect(
    await screen.findByText('No governance wallet found in this browser'),
  ).toBeVisible();
  expect(screen.getByRole('button', { name: 'Reload page' })).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Use CardanoSigner' }));
  expect(screen.getByRole('tab', { name: 'CardanoSigner' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  expect(
    screen.getByRole('button', { name: 'Get signing data' }),
  ).toBeDisabled();
  expect(screen.getAllByRole('dialog')).toHaveLength(1);
});
test('progress, decline and retry stay in the modal; success returns the real account without navigation', async () => {
  let complete!: (result: AuthResult) => void;
  let options!: WalletConnectOptions;
  mocks.connect.mockImplementation((_method, params) => {
    options = params;
    return new Promise((r) => {
      complete = r;
    });
  });
  const onSignedIn = vi.fn(),
    onClose = vi.fn();
  mount({ onSignedIn, onClose });
  const row = await screen.findByRole('button', { name: 'Eternl' });
  act(() => row.focus());
  fireEvent.click(row);
  expect(screen.getByRole('heading', { name: 'Connect Eternl' })).toBeVisible();
  expect(screen.getByText('Connection')).toBeVisible();
  act(() =>
    options.onProgress!({ step: 'signing', stakeAddress: 'stake1actual' }),
  );
  expect(screen.getByText('Signature · no fee')).toBeVisible();
  await waitFor(() =>
    expect(
      screen.getByRole('heading', { name: 'Sign a message to sign in' }),
    ).toHaveFocus(),
  );
  expect(screen.getByText('stake1actual')).toBeVisible();
  await act(async () =>
    complete({
      success: false,
      outcome: { kind: 'declined', step: 'signing' },
    }),
  );
  expect(screen.getByText('You declined the signature')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  await act(async () =>
    complete({
      success: true,
      accountInfo: {
        address: '',
        addressBech32: 'addr1actual',
        stakeKeyBech32: 'stake1actual',
      },
    }),
  );
  expect(onSignedIn).toHaveBeenCalledWith('stake1actual');
  expect(onClose).toHaveBeenCalledTimes(1);
});
test.each<[WalletAuthOutcome, string]>([
  [
    { kind: 'wrong_network', walletNetwork: 0, expectedNetwork: 1 },
    'Your wallet is on a different network',
  ],
  [{ kind: 'verification_failed' }, 'We could not sign you in'],
  [{ kind: 'failed' }, 'We could not sign you in'],
  [{ kind: 'declined', step: 'connecting' }, 'You are not signed in'],
])('has a recoverable screen for %j', async (outcome, title) => {
  mocks.connect.mockResolvedValue({ success: false, outcome });
  mount();
  fireEvent.click(await screen.findByRole('button', { name: 'Eternl' }));
  expect(await screen.findByRole('heading', { name: title })).toBeVisible();
  expect(screen.getByRole('button', { name: 'Try again' })).toBeVisible();
});
test('cancel aborts the request and ignores a late success', async () => {
  let complete!: (result: AuthResult) => void;
  let signal!: AbortSignal;
  mocks.connect.mockImplementation((_method, params) => {
    signal = params.signal!;
    return new Promise((r) => {
      complete = r;
    });
  });
  const onSignedIn = vi.fn(),
    onClose = vi.fn();
  mount({ onSignedIn, onClose });
  fireEvent.click(await screen.findByRole('button', { name: 'Eternl' }));
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(signal.aborted).toBe(true);
  await act(async () => complete({ success: true }));
  expect(onSignedIn).not.toHaveBeenCalled();
  expect(onClose).toHaveBeenCalledTimes(1);
});

test('success notice names the actual stake address and network, and can be dismissed', () => {
  const onDismiss = vi.fn();
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <SignedInNotice address="stake1actual" onDismiss={onDismiss} />
    </NextIntlClientProvider>,
  );
  expect(screen.getByText('You are signed in')).toBeVisible();
  expect(
    screen.getByText(/Signed in as stake1actual on Mainnet/),
  ).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Close' }));
  expect(onDismiss).toHaveBeenCalledOnce();
});

test('CardanoSigner replaces the file picker within the same named modal', async () => {
  mount();
  fireEvent.click(screen.getByRole('tab', { name: 'CardanoSigner' }));
  expect(
    await screen.findByRole('textbox', { name: 'Stake address' }),
  ).toBeVisible();
  expect(document.querySelector('input[type="file"]')).toBeNull();
  expect(
    screen.queryByRole('button', { name: /Generate file/ }),
  ).not.toBeInTheDocument();
  expect(screen.getAllByRole('dialog')).toHaveLength(1);
});

test('switching back to Browser wallet clears and cancels the offline signing request', async () => {
  const { cardanoSignerChallenge } =
    await import('@/services/requests/cardanoSignerChallenge');
  vi.mocked(cardanoSignerChallenge).mockImplementation(
    () => new Promise(() => {}),
  );
  mount();
  fireEvent.click(screen.getByRole('tab', { name: 'CardanoSigner' }));
  fireEvent.input(screen.getByRole('textbox', { name: 'Stake address' }), {
    target: { value: 'stake_test1uq' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Get signing data' }));
  const signal = vi.mocked(cardanoSignerChallenge).mock.calls[0][1];
  fireEvent.click(screen.getByRole('tab', { name: 'Browser wallet' }));
  expect(signal?.aborted).toBe(true);
  fireEvent.click(screen.getByRole('tab', { name: 'CardanoSigner' }));
  expect(screen.getByRole('textbox', { name: 'Stake address' })).toHaveValue(
    '',
  );
});

test.each([false, true])(
  'browser wallet forwards remembered sign-in=%s',
  async (rememberMe) => {
    mocks.connect.mockResolvedValue({
      success: false,
      outcome: { kind: 'failed' },
    });
    mount();
    const checkbox = screen.getByRole('checkbox', {
      name: messages.walletSignIn.keepSignedIn,
    });
    if (rememberMe) fireEvent.click(checkbox);
    fireEvent.click(await screen.findByRole('button', { name: 'Eternl' }));
    await waitFor(() =>
      expect(mocks.connect).toHaveBeenCalledWith(
        AuthMethod.HOT_WALLET,
        expect.objectContaining({ rememberMe }),
      ),
    );
  },
);

test('the same remembered sign-in choice is available on the signer tab with no wallet installed', async () => {
  window.cardano = {};
  mount();
  fireEvent.click(screen.getByRole('tab', { name: 'CardanoSigner' }));
  const checkbox = screen.getByRole('checkbox', {
    name: messages.walletSignIn.keepSignedIn,
  });
  expect(checkbox).not.toBeChecked();
  fireEvent.click(checkbox);
  expect(checkbox).toBeChecked();
  fireEvent.click(screen.getByRole('tab', { name: 'Browser wallet' }));
  fireEvent.click(screen.getByRole('tab', { name: 'CardanoSigner' }));
  expect(
    screen.getByRole('checkbox', { name: messages.walletSignIn.keepSignedIn }),
  ).toBeChecked();
});

test('connecting a browser wallet chooses a role before creating or signing any challenge', async () => {
  const stake = 'e1' + '34'.repeat(28);
  const signData = vi.fn();
  const roleSignData = vi.fn();
  window.cardano.eternl.enable = vi.fn().mockResolvedValue({
    getNetworkId: async () => 1,
    getRewardAddresses: async () => [stake],
    cip95: {
      getPubDRepKey: async () => '37'.repeat(32),
      signData: roleSignData,
    },
    signData,
  });
  mocks.get.mockImplementation(async (path: string) => {
    if (path === `/voters/${addressHexToBech32(stake)}/delegation`)
      return { data: null };
    if (path.endsWith('/is-registered')) return { data: { registered: true } };
    throw new Error(`Unexpected request: ${path}`);
  });
  mount({ roleFirst: true });
  fireEvent.click(await screen.findByRole('button', { name: 'Eternl' }));
  expect(
    await screen.findByRole('heading', { name: 'Choose your role' }),
  ).toBeVisible();
  expect(screen.getByRole('button', { name: 'DRep' })).toBeEnabled();
  expect(
    screen.getByRole('button', { name: 'Cardanizen / Stakeholder' }),
  ).toBeEnabled();
  expect(
    screen.getByRole('button', { name: 'Stake pool operator' }),
  ).toBeDisabled();
  expect(
    screen.getByRole('button', { name: 'Committee member' }),
  ).toBeDisabled();
  expect(mocks.connect).not.toHaveBeenCalled();
  expect(mocks.post).not.toHaveBeenCalled();
  expect(signData).not.toHaveBeenCalled();
  expect(roleSignData).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'DRep' }));
  expect(getRoleMenuState()).toMatchObject({
    signingIn: 'drep',
    browserProof: {
      credential: expect.stringMatching(/^drep1/),
      stakeAddress: addressHexToBech32(stake),
    },
  });
  expect(mocks.connect).not.toHaveBeenCalled();
  expect(mocks.post).not.toHaveBeenCalled();
});

test('a role selected before connecting goes straight to verification', async () => {
  const stake = `e1${'34'.repeat(28)}`;
  const api = {
    getNetworkId: async () => 1,
    getRewardAddresses: async () => [stake],
    signData: vi.fn(),
  };
  window.cardano.eternl.enable = vi.fn().mockResolvedValue(api);
  const onClose = vi.fn();
  mount({ roleFirst: 'stakeholder', onClose });
  fireEvent.click(await screen.findByRole('button', { name: 'Eternl' }));
  await waitFor(() =>
    expect(getRoleMenuState()).toMatchObject({
      signingIn: 'stakeholder',
      browserProof: {
        credential: addressHexToBech32(stake),
        stakeAddress: addressHexToBech32(stake),
        api,
      },
    }),
  );
  expect(
    screen.queryByRole('heading', { name: 'Choose your role' }),
  ).toBeNull();
  expect(onClose).toHaveBeenCalledOnce();
  expect(window.cardano.eternl.enable).toHaveBeenCalledOnce();
  expect(api.signData).not.toHaveBeenCalled();
  expect(mocks.connect).not.toHaveBeenCalled();
});

test('claim entry never offers stake sign-in in place of a missing DRep key', async () => {
  window.cardano.eternl.enable = vi.fn().mockResolvedValue({
    getNetworkId: async () => 1,
    getRewardAddresses: async () => [`e1${'34'.repeat(28)}`],
    signData: vi.fn(),
  });
  mount({ roleFirst: 'drep', claimEntry: true });
  fireEvent.click(await screen.findByRole('button', { name: 'Eternl' }));
  expect(
    await screen.findByText(messages.claimEntry.matchingWallet),
  ).toBeVisible();
  expect(screen.queryByText(messages.walletSignIn.accountOnly)).toBeNull();
  expect(screen.queryByText('Cardanizen / Stakeholder')).toBeNull();
  fireEvent.click(screen.getByText(messages.walletSignIn.chooseAnother));
  expect(
    await screen.findByRole('tab', { name: 'CardanoSigner' }),
  ).toBeVisible();
  expect(mocks.connect).not.toHaveBeenCalled();
});

test('an unavailable preselected role still offers eligible choices', async () => {
  window.cardano.eternl.enable = vi.fn().mockResolvedValue({
    getNetworkId: async () => 1,
    getRewardAddresses: async () => [`e1${'34'.repeat(28)}`],
    signData: vi.fn(),
  });
  mount({ roleFirst: 'drep' });
  fireEvent.click(await screen.findByRole('button', { name: 'Eternl' }));
  expect(
    await screen.findByRole('heading', { name: 'Choose your role' }),
  ).toBeVisible();
  expect(screen.getByRole('button', { name: 'DRep' })).toBeDisabled();
  expect(
    screen.getByRole('button', { name: 'Cardanizen / Stakeholder' }),
  ).toBeEnabled();
  expect(getRoleMenuState().signingIn).toBeNull();
});

test('a rejected governance extension still offers explicit account-only sign-in', async () => {
  const stake = `e1${'34'.repeat(28)}`;
  const signData = vi.fn();
  window.cardano.eternl.enable = vi
    .fn()
    .mockRejectedValueOnce({ code: -1 })
    .mockResolvedValueOnce({
      getNetworkId: async () => 1,
      getRewardAddresses: async () => [stake],
      signData,
    });
  mocks.connect.mockResolvedValue({ success: true });
  mount({ roleFirst: true });
  fireEvent.click(await screen.findByRole('button', { name: 'Eternl' }));
  const accountOnly = await screen.findByRole('button', {
    name: messages.walletSignIn.accountOnly,
  });
  expect(accountOnly).toBeEnabled();
  expect(screen.getByRole('button', { name: 'DRep' })).toBeDisabled();
  expect(
    screen.getByRole('button', { name: 'Cardanizen / Stakeholder' }),
  ).toBeEnabled();
  expect(mocks.connect).not.toHaveBeenCalled();
  expect(signData).not.toHaveBeenCalled();
  fireEvent.click(accountOnly);
  await waitFor(() => expect(mocks.connect).toHaveBeenCalledTimes(1));
  expect(mocks.connect).toHaveBeenCalledWith(
    AuthMethod.HOT_WALLET,
    expect.objectContaining({ walletName: 'eternl' }),
  );
});
