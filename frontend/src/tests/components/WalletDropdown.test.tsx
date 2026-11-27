import { act, fireEvent, screen, within } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import messages from '../../../messages/en.json';
import { createAgent } from '@ui-sdk/react/agent';
import { WalletDropdown } from '@/components/molecules/WalletDropdown';
import { renderUi, expectNoAxeViolations } from './ui/helpers';

const state = vi.hoisted(() => ({
  connected: false,
  connecting: false,
  file: false,
  owner: false,
  loading: false,
  error: false,
  setUserInfo: vi.fn(),
  disconnect: vi.fn(),
  openModal: vi.fn(),
  ownership: vi.fn(),
}));
vi.mock('@/context/globalContext', () => ({
  useWallet: () => ({
    wallet: {
      isConnected: state.connected,
      isConnecting: state.connecting,
      stakeKeyBech32: 'stake1u9abcdefghijk4f9a',
      dRepIdBech32: 'drep1voter',
    },
    user: { dRepProfilesClaimed: [{ claimedDRepBech32: 'drep1profile' }] },
    activeWallet: state.file ? 'cardano_signer' : 'hot_wallet',
    disconnectWallet: state.disconnect,
    setUserInfo: state.setUserInfo,
  }),
  useModals: () => ({ openModal: state.openModal }),
  ModalType: { LOGIN: 'login' },
}));
vi.mock('@/hooks/useGetOwnership', () => ({
  useGetOwnership: (args: unknown) => {
    state.ownership(args);
    return {
      ownership: { result: state.owner },
      isOwnershipLoading: state.loading,
      isError: state.error,
    };
  },
}));
const agent = createAgent();
async function open() {
  const button = await screen.findByRole('button', { name: /^Wallet/ });
  fireEvent.click(button);
  return screen.findByRole('menu');
}
beforeEach(() => {
  vi.clearAllMocks();
  Object.assign(state, {
    connected: false,
    connecting: false,
    file: false,
    owner: false,
    loading: false,
    error: false,
  });
  state.disconnect.mockResolvedValue(undefined);
});
test('signed out shows one connect action and network, never wallet choices or owner links', async () => {
  renderUi(<WalletDropdown />);
  const menu = await open();
  expect(within(menu).getByText('No wallet connected')).toBeVisible();
  expect(within(menu).getByText('Mainnet')).toBeVisible();
  expect(within(menu).getAllByRole('menuitem')).toHaveLength(1);
  fireEvent.click(
    within(menu).getByRole('menuitem', { name: 'Connect wallet' }),
  );
  expect(state.openModal).toHaveBeenCalledWith('login');
  expect(state.ownership).toHaveBeenCalledWith({ drepId: '', voterId: '' });
});
test('connecting trigger is busy, disabled and cannot start a second login', async () => {
  state.connecting = true;
  renderUi(<WalletDropdown />);
  const button = await screen.findByRole('button', {
    name: 'Connecting wallet',
  });
  expect(button).toHaveAttribute('aria-busy', 'true');
  expect(button).toHaveAttribute('aria-disabled', 'true');
  fireEvent.click(button);
  expect(state.openModal).not.toHaveBeenCalled();
  expect(screen.queryByRole('menu')).not.toBeInTheDocument();
});
test.each([
  [false, false, false],
  [true, true, false],
  [true, false, true],
])(
  'connection or stale ownership cannot grant owner actions (%s, %s, %s)',
  async (owner, loading, error) => {
    Object.assign(state, { connected: true, owner, loading, error });
    renderUi(<WalletDropdown />);
    const menu = await open();
    expect(
      within(menu).queryByRole('menuitem', { name: 'Write a note' }),
    ).not.toBeInTheDocument();
    expect(
      within(menu).queryByRole('menuitem', { name: 'Edit profile' }),
    ).not.toBeInTheDocument();
    if (!loading && !error)
      expect(
        within(menu).getByRole('menuitem', { name: 'Claim a DRep profile' }),
      ).toHaveAttribute(
        'href',
        '/en/dreps/workflow/profile/new?drep=drep1voter',
      );
  },
);
test('verified owner sees localized destinations, shortened address and the correct signout label', async () => {
  Object.assign(state, { connected: true, owner: true });
  const view = renderUi(<WalletDropdown />);
  const menu = await open();
  expect(within(menu).getByText('Connected')).toBeVisible();
  expect(within(menu).getByText('stake1u9…4f9a')).toHaveAttribute(
    'title',
    'stake1u9abcdefghijk4f9a',
  );
  expect(
    within(menu).getByRole('menuitem', { name: 'My DRep profile' }),
  ).toHaveAttribute('href', '/en/dreps/drep1profile');
  expect(
    within(menu).getByRole('menuitem', { name: 'Edit profile' }),
  ).toHaveAttribute('href', '/en/dreps/workflow/profile/update/step1');
  expect(
    within(menu).getByRole('menuitem', { name: 'Write a note' }),
  ).toHaveAttribute('href', '/en/dreps/workflow/notes/new');
  expect(
    within(menu).getByRole('menuitem', { name: 'My voter page' }),
  ).toHaveAttribute('href', '/en/voters/drep1voter');
  const last = within(menu).getAllByRole('menuitem').at(-1)!;
  expect(last).toHaveAccessibleName('Sign out / switch wallet');
  await act(async () => {
    fireEvent.click(last);
  });
  expect(state.disconnect).toHaveBeenCalledTimes(1);
  state.connected = false;
  view.rerender(
    <NextIntlClientProvider locale="en" messages={messages}>
      <WalletDropdown />
    </NextIntlClientProvider>,
  );
  await open();
  expect(
    screen.getByRole('menuitem', { name: 'Connect wallet' }),
  ).toBeVisible();
});
test('CardanoSigner sessions say Sign out, not switch wallet', async () => {
  Object.assign(state, { connected: true, file: true });
  renderUi(<WalletDropdown />);
  const menu = await open();
  expect(
    within(menu).getByRole('menuitem', { name: 'Sign out' }),
  ).toBeVisible();
  expect(within(menu).getByText('Signed in with CardanoSigner')).toBeVisible();
  expect(
    within(menu).queryByText('Sign out / switch wallet'),
  ).not.toBeInTheDocument();
});
test('failed signout is visible and can be retried', async () => {
  state.connected = true;
  state.disconnect.mockRejectedValueOnce(new Error('offline'));
  renderUi(<WalletDropdown />);
  await open();
  await act(async () => {
    fireEvent.click(
      screen.getByRole('menuitem', { name: 'Sign out / switch wallet' }),
    );
  });
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'We could not sign you out. Try again.',
  );
  await act(async () => {
    fireEvent.click(
      screen.getByRole('menuitem', { name: 'Sign out / switch wallet' }),
    );
  });
  expect(state.disconnect).toHaveBeenCalledTimes(2);
});
test('a failed signout notice clears when the menu is reopened', async () => {
  state.connected = true;
  state.disconnect.mockRejectedValueOnce(new Error('offline'));
  renderUi(<WalletDropdown />);
  await open();
  await act(async () => {
    fireEvent.click(
      screen.getByRole('menuitem', { name: 'Sign out / switch wallet' }),
    );
  });
  expect(await screen.findByRole('alert')).toBeVisible();
  fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
  expect(
    await screen.findByRole('button', { name: /^Wallet/ }),
  ).toHaveAttribute('aria-expanded', 'false');
  await open();
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});
test('agent can open and operate the named wallet menu', async () => {
  renderUi(<WalletDropdown />);
  await act(async () => {
    const result = await agent.act({
      steps: [
        {
          ref: agent
            .snapshot()
            .find(
              (c) =>
                !c.offPage && c.component === 'menu' && c.label === 'Wallet',
            )!.ref,
          action: 'open',
        },
      ],
    });
    expect(result.ok, result.error?.message).toBe(true);
  });
  for (const c of agent
    .snapshot()
    .filter((c) => !c.offPage && c.component !== 'more'))
    expect(c.label).toBeTruthy();
  await expectNoAxeViolations(screen.getByRole('menu'));
});
