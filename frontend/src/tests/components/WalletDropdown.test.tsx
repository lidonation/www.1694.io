import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import messages from '../../../messages/en.json';
import { createAgent } from '@ui-sdk/react/agent';
import { WalletDropdown as Dropdown } from '@/components/molecules/WalletDropdown';
import { MobileMenuAccount } from '@/components/layout/MobileMenuAccount';
import { PreferencesDialog } from '@/components/preferences/PreferencesDialog';
import { closePreferences } from '@/components/preferences/dialogState';
import { AccountMenuProvider } from '@/context/accountMenuContext';
import {
  getRoleMenuState,
  openWalletMenu,
  resetRoleMenuForTests,
} from '@/components/roles/roleMenu';
import { renderUi, expectNoAxeViolations } from './ui/helpers';
import { resetVisibleAdaHandleCache } from '@/hooks/useVisibleAdaHandle';

const state = vi.hoisted(() => ({
  roles: vi.fn(),
  switchRole: vi.fn(),
  session: vi.fn(),
  endRole: vi.fn(),
  connected: false,
  mine: vi.fn(),
  connecting: false,
  hasDrepKey: true,
  file: false,
  owner: false,
  loading: false,
  error: false,
  setUserInfo: vi.fn(),
  disconnect: vi.fn(),
  openModal: vi.fn(),
  requestSignIn: vi.fn(),
  ownership: vi.fn(),
  profiles: [{ claimedDRepBech32: 'drep1profile' }],
  stake: 'stake1u9abcdefghijk4f9a',
  showHandles: true,
}));
vi.mock('@/hooks/useShowAdaHandles', () => ({
  useShowAdaHandles: () => state.showHandles,
  getShowAdaHandles: () => state.showHandles,
}));
vi.mock('@/auth/governanceSession', () => ({
  getVerifiedRoles: state.roles,
  switchGovernanceRole: state.switchRole,
  getGovernanceSession: state.session,
  endGovernanceSession: state.endRole,
}));
vi.mock('@/context/authContext', () => ({
  useAuth: () => ({
    isAuthenticated: state.connected,
    requestSignIn: state.requestSignIn,
    accountInfo: { stakeKeyBech32: 'stake_fixture' },
  }),
}));
vi.mock('@/services/requests/donorNames', async (original) => ({
  ...(await original<object>()),
  getMyDonations: state.mine,
}));
let client: QueryClient;
const reviewApi = vi.fn();
vi.mock('next/navigation', async (original) => ({
  ...(await original<object>()),
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => '/en',
  useParams: () => ({ locale: 'en' }),
}));
vi.mock('@/context/globalContext', () => ({
  useWallet: () => ({
    wallet: {
      isConnected: state.connected,
      isConnecting: state.connecting,
      stakeKeyBech32: state.stake,
      dRepIdBech32: state.hasDrepKey ? 'drep1voter' : undefined,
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
  useGetOwnership: () => ({
    ownership: { result: state.owner },
    isOwnershipLoading: state.loading,
    isError: state.error,
  }),
}));
vi.mock('@/hooks/useProfileOwnership', () => ({
  useProfileOwnership: (id: string) => {
    state.ownership(id);
    let ownershipState = state.owner ? 'owner-claimed' : 'not-owner';
    if (state.loading) ownershipState = 'checking';
    if (state.error) ownershipState = 'unavailable';
    return {
      state: ownershipState,
      isOwner: state.owner && !state.loading && !state.error,
      retry: vi.fn(),
    };
  },
}));
vi.mock('@/hooks/useGetVoterClaimedProfilesQuery', () => ({
  useGetVoterClaimedProfilesQuery: () => ({
    claimedProfiles: state.profiles,
    isClaimedProfilesLoading: false,
    fetchError: null,
  }),
}));
vi.mock('@/hooks/useGetDRepMetadataQuery', () => ({
  useGetDRepMetadataQuery: (id: string) => ({
    metadata: {
      body: {
        givenName:
          id === 'second'
            ? 'A very long profile name that must be truncated without hiding its accessible name'
            : 'Ada Lovelace',
      },
    },
  }),
}));
function MenuTestProviders({ children }: { children: React.ReactNode }) {
  return (
    <QueryClientProvider client={client}>
      <AccountMenuProvider>{children}</AccountMenuProvider>
    </QueryClientProvider>
  );
}
function WalletDropdown() {
  return (
    <MenuTestProviders>
      <Dropdown />
    </MenuTestProviders>
  );
}
const agent = createAgent();
async function open() {
  const button = await screen.findByRole('button', { name: /^Wallet/ });
  fireEvent.click(button);
  return screen.findByRole('menu');
}
beforeEach(() => {
  closePreferences();
  window.matchMedia = vi.fn().mockReturnValue({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  });
  vi.clearAllMocks();
  state.mine.mockResolvedValue([]);
  state.roles.mockResolvedValue([]);
  state.session.mockRejectedValue({ response: { status: 401 } });
  state.endRole.mockResolvedValue(undefined);
  resetRoleMenuForTests();
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  Object.assign(state, {
    connected: false,
    connecting: false,
    hasDrepKey: true,
    file: false,
    owner: false,
    loading: false,
    error: false,
    stake: 'stake1u9abcdefghijk4f9a',
    showHandles: true,
  });
  state.profiles = [{ claimedDRepBech32: 'drep1profile' }];
  localStorage.setItem('wallet_data_name', JSON.stringify('eternl'));
  Object.assign(window, { cardano: { eternl: { name: 'Eternl' } } });
  state.disconnect.mockResolvedValue(undefined);
  // The review API answers 404 to everyone off the reviewers' list.
  reviewApi.mockResolvedValue(new Response(null, { status: 404 }));
  vi.stubGlobal('fetch', reviewApi);
});
afterEach(() => vi.unstubAllGlobals());
test('signed out starts at roles, without a redundant connect action', async () => {
  renderUi(<WalletDropdown />);
  const menu = await open();
  expect(within(menu).getByText('No wallet connected')).toBeVisible();
  expect(within(menu).getByText('Preview')).toBeVisible();
  expect(within(menu).getAllByRole('menuitem')).toHaveLength(2);
  expect(
    within(menu).queryByRole('menuitem', { name: 'Connect wallet' }),
  ).not.toBeInTheDocument();
  fireEvent.click(within(menu).getByTestId('wallet-menu-roles'));
  expect(await screen.findByTestId('wallet-role-picker')).toBeVisible();
  expect(state.openModal).not.toHaveBeenCalled();
  expect(state.ownership).toHaveBeenCalledWith('');
});

test('a stake-only session can start independent DRep verification', async () => {
  Object.assign(state, { connected: true, hasDrepKey: false });
  renderUi(<WalletDropdown />);
  const menu = await open();
  fireEvent.click(within(menu).getByTestId('wallet-menu-roles'));
  const drep = await screen.findByRole('menuitem', { name: /^DRep/ });
  expect(drep).toHaveTextContent('Sign in');
  expect(drep).not.toHaveAttribute('aria-disabled', 'true');
  expect(
    screen.getByRole('menuitem', { name: /Find your DRep profile/ }),
  ).toHaveAttribute('href', '/en/dreps/list');
  fireEvent.click(drep);
  expect(getRoleMenuState().signingIn).toBe('drep');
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
    expect(
      within(menu).queryByRole('menuitem', { name: 'Claim my profile' }),
    ).not.toBeInTheDocument();
  },
);
test('verified owner sees localized destinations, shortened address and the correct signout label', async () => {
  Object.assign(state, { connected: true, owner: true });
  const view = renderUi(<WalletDropdown />);
  const menu = await open();
  expect(within(menu).getByText('Connected with Eternl')).toBeVisible();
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
  ).toHaveAttribute('href', '/en/dreps/workflow/notes/new?drep=drep1profile');
  expect(
    within(menu).getByRole('menuitem', { name: 'Voting Center' }),
  ).toHaveAttribute('href', '/en/voting-center');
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
    screen.getByRole('menuitem', { name: /^Sign into one or more roles/ }),
  ).toBeVisible();
});
test('CardanoSigner sessions say Sign out, not switch wallet', async () => {
  Object.assign(state, { connected: true, file: true });
  renderUi(<WalletDropdown />);
  const menu = await open();
  expect(
    within(menu).getByRole('menuitem', { name: 'Sign out' }),
  ).toBeVisible();
  expect(within(menu).getByText('Signed in with a login file')).toBeVisible();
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

test('profile selection keeps the session and retargets every owner action', async () => {
  Object.assign(state, {
    connected: true,
    owner: true,
    profiles: [
      { claimedDRepBech32: 'drep1profile' },
      { claimedDRepBech32: 'second' },
    ],
  });
  renderUi(<WalletDropdown />);
  const menu = await open();
  expect(within(menu).getByText('Your profiles')).toBeVisible();
  expect(
    within(menu).getByRole('menuitemradio', { name: 'Ada Lovelace' }),
  ).toHaveAttribute('aria-checked', 'true');
  const name =
    'A very long profile name that must be truncated without hiding its accessible name';
  const second = within(menu).getByRole('menuitemradio', { name });
  expect(within(second).getByText(name)).toHaveClass('truncate');
  await expectNoAxeViolations(menu);
  fireEvent.click(second);
  expect(second).toHaveAttribute('aria-checked', 'true');
  expect(state.disconnect).not.toHaveBeenCalled();
  expect(state.ownership).toHaveBeenLastCalledWith('second');
  expect(
    within(menu).getByRole('menuitem', { name: 'My DRep profile' }),
  ).toHaveAttribute('href', '/en/dreps/second');
  expect(
    within(menu).getByRole('menuitem', { name: 'Write a note' }),
  ).toHaveAttribute('href', '/en/dreps/workflow/notes/new?drep=second');
  fireEvent.click(within(menu).getByRole('menuitem', { name: 'Edit profile' }));
  expect(state.setUserInfo).toHaveBeenCalledWith({
    dRepClaimInfo: { dRepIDToClaimBech32: 'second' },
  });
});

test('arrows reach profile choices and Escape returns focus to the wallet button', async () => {
  Object.assign(state, {
    connected: true,
    owner: true,
    profiles: [
      { claimedDRepBech32: 'drep1profile' },
      { claimedDRepBech32: 'second' },
    ],
  });
  renderUi(<WalletDropdown />);
  const trigger = await screen.findByRole('button', { name: /^Wallet/ });
  act(() => trigger.focus());
  fireEvent.keyDown(trigger, { key: 'ArrowDown' });
  const first = await screen.findByRole('menuitemradio', {
    name: 'Ada Lovelace',
  });
  await vi.waitFor(() => expect(first).toHaveFocus());
  fireEvent.keyDown(first, { key: 'ArrowDown' });
  const second = screen.getAllByRole('menuitemradio')[1];
  expect(second).toHaveFocus();
  fireEvent.keyDown(second, { key: 'Escape' });
  await vi.waitFor(() => expect(trigger).toHaveFocus());
  expect(screen.queryByRole('menu')).not.toBeInTheDocument();
});

test('desktop and mobile share one selection when changing viewport', async () => {
  Object.assign(state, {
    connected: true,
    owner: true,
    profiles: [
      { claimedDRepBech32: 'drep1profile' },
      { claimedDRepBech32: 'second' },
    ],
  });
  renderUi(
    <MenuTestProviders>
      <Dropdown />
      <MobileMenuAccount onNavigate={vi.fn()} />
    </MenuTestProviders>,
  );
  const mobileGroup = screen.getByRole('radiogroup', { name: 'Your profiles' });
  fireEvent.click(within(mobileGroup).getAllByRole('radio')[1]);
  const menu = await open();
  expect(within(menu).getAllByRole('menuitemradio')[1]).toHaveAttribute(
    'aria-checked',
    'true',
  );
  fireEvent.click(within(menu).getAllByRole('menuitemradio')[0]);
  expect(within(mobileGroup).getAllByRole('radio')[0]).toHaveAttribute(
    'aria-checked',
    'true',
  );
  expect(state.disconnect).not.toHaveBeenCalled();
});

test.each([
  { owner: false, profiles: [] },
  { owner: true, profiles: [{ claimedDRepBech32: 'drep1profile' }] },
  {
    owner: true,
    profiles: [
      { claimedDRepBech32: 'drep1profile' },
      { claimedDRepBech32: 'second' },
    ],
  },
])(
  'each wallet variant ends its session and returns to the roles menu ($owner, $profiles.length)',
  async (variant) => {
    Object.assign(state, variant, { connected: true });
    const view = renderUi(<WalletDropdown />);
    const menu = await open();
    expect(menu).not.toHaveTextContent(/Disconnect|Logout/);
    const last = within(menu).getAllByRole('menuitem').at(-1)!;
    expect(last).toHaveAccessibleName('Sign out / switch wallet');
    await act(async () => fireEvent.click(last));
    expect(state.disconnect).toHaveBeenCalledTimes(1);
    state.connected = false;
    view.rerender(
      <NextIntlClientProvider locale="en" messages={messages}>
        <WalletDropdown />
      </NextIntlClientProvider>,
    );
    await open();
    expect(
      screen.getByRole('menuitem', { name: /^Sign into one or more roles/ }),
    ).toBeVisible();
  },
);

test('the active profile survives a header remount during navigation', async () => {
  Object.assign(state, {
    connected: true,
    owner: true,
    profiles: [
      { claimedDRepBech32: 'drep1profile' },
      { claimedDRepBech32: 'second' },
    ],
  });
  const view = renderUi(
    <MenuTestProviders>
      <Dropdown key="home" />
    </MenuTestProviders>,
  );
  const menu = await open();
  fireEvent.click(within(menu).getAllByRole('menuitemradio')[1]);
  view.rerender(
    <NextIntlClientProvider locale="en" messages={messages}>
      <MenuTestProviders>
        <Dropdown key="profile-page" />
      </MenuTestProviders>
    </NextIntlClientProvider>,
  );
  const nextMenu = await open();
  expect(within(nextMenu).getAllByRole('menuitemradio')[1]).toHaveAttribute(
    'aria-checked',
    'true',
  );
  expect(state.disconnect).not.toHaveBeenCalled();
});

// Wallet / login-file × owner / non-owner, plus the signed-out fifth variant.
test.each([
  [false, false, false],
  [true, false, false],
  [true, false, true],
  [true, true, false],
  [true, true, true],
])(
  'Preferences opens from account variant (%s, %s, %s)',
  async (connected, file, owner) => {
    Object.assign(state, { connected, file, owner });
    renderUi(
      <>
        <WalletDropdown />
        <PreferencesDialog />
      </>,
    );
    const menu = await open();
    const row = within(menu).getByRole('menuitem', { name: 'Preferences' });
    const rows = within(menu).getAllByRole('menuitem');
    if (connected) expect(rows.indexOf(row)).toBe(rows.length - 2);
    else
      expect(rows.map((item) => item.textContent)).toEqual([
        expect.stringContaining('Sign into one or more roles'),
        'Preferences',
      ]);
    row.focus();
    fireEvent.keyDown(row, { key: 'Enter' });
    const dialog = await screen.findByRole('dialog', { name: 'Preferences' });
    expect(dialog.contains(document.activeElement)).toBe(true);
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(row).toHaveFocus();
  },
);

test('loads the donations row after other actions and does not refetch on reopen', async () => {
  state.connected = true;
  let resolve!: (value: object[]) => void;
  state.mine.mockReturnValue(
    new Promise((done) => {
      resolve = done;
    }),
  );
  renderUi(<WalletDropdown />);
  const menu = await open();
  expect(
    within(menu).getByRole('menuitem', { name: 'My voter page' }),
  ).toBeVisible();
  expect(
    within(menu).queryByRole('menuitem', { name: 'My donations' }),
  ).toBeNull();
  await act(async () => resolve([{ reference: 'first' }]));
  const row = await within(menu).findByRole('menuitem', {
    name: 'My donations',
  });
  expect(row).toHaveAttribute('href', '/en/my-donations');
  expect(row.previousElementSibling).toHaveAccessibleName('My voter page');
  fireEvent.keyDown(row, { key: 'Escape' });
  await open();
  expect(state.mine).toHaveBeenCalledOnce();
});
test('does not show a donations row for an empty wallet', async () => {
  state.connected = true;
  renderUi(<WalletDropdown />);
  const menu = await open();
  await vi.waitFor(() =>
    expect(
      client.getQueryState(['donor-names', 'mine', 'stake_fixture', null])
        ?.status,
    ).toBe('success'),
  );
  expect(
    within(menu).queryByRole('menuitem', { name: 'My donations' }),
  ).toBeNull();
});

test('a reviewer sees Review with the number waiting in both account menus; nobody else does', async () => {
  Object.assign(state, { connected: true });
  reviewApi.mockImplementation(async () =>
    Response.json({
      claims: 4,
      disputes: 2,
      changes: 3,
      plutus: 0,
      total: 9,
    }),
  );
  const view = renderUi(
    <MenuTestProviders>
      <Dropdown />
      <MobileMenuAccount onNavigate={vi.fn()} />
    </MenuTestProviders>,
  );
  const mobile = await screen.findByRole('link', { name: /^Review 9 waiting/ });
  expect(mobile).toHaveAttribute('href', '/en/review');
  expect(mobile).toHaveTextContent(
    'Only accounts on the reviewers’ list see this.',
  );
  const menu = await open();
  const item = within(menu).getByRole('menuitem', {
    name: /^Review 9 waiting/,
  });
  expect(item).toHaveAttribute('href', '/en/review');
  expect(new URL(reviewApi.mock.calls[0][0], 'http://api.test').pathname).toBe(
    '/entity-review/queues',
  );
  expect(reviewApi.mock.calls[0][1]).toMatchObject({ credentials: 'include' });
  await expectNoAxeViolations(view.container);

  // Signing out removes it without a reload.
  Object.assign(state, { connected: false });
  view.rerender(
    <NextIntlClientProvider locale="en" messages={messages}>
      <MenuTestProviders>
        <Dropdown />
      </MenuTestProviders>
    </NextIntlClientProvider>,
  );
  expect(screen.queryByRole('link', { name: /^Review/ })).toBeNull();
  fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
  expect(screen.queryByRole('menuitem', { name: /^Review/ })).toBeNull();
});

test.each([
  ['404', () => new Response(null, { status: 404 })],
  ['a failure', () => new Response(null, { status: 500 })],
])(
  'a counts answer of %s shows no Review item and no error',
  async (_, answer) => {
    Object.assign(state, { connected: true, owner: true });
    reviewApi.mockImplementation(async () => answer());
    renderUi(
      <MenuTestProviders>
        <MobileMenuAccount onNavigate={vi.fn()} />
      </MenuTestProviders>,
    );
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(reviewApi).toHaveBeenCalled();
    expect(screen.queryByRole('link', { name: /^Review/ })).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  },
);

test('shows a failed role switch and keeps the menu open for retry', async () => {
  state.connected = true;
  state.roles.mockResolvedValue([{ role: 'spo', credential: 'pool1fixture' }]);
  state.switchRole.mockRejectedValue(new Error('chain_unavailable'));
  renderUi(<WalletDropdown />);
  await open();
  fireEvent.click(await screen.findByTestId('wallet-menu-roles'));
  const spo = await screen.findByRole('menuitem', {
    name: /Stake pool operator.*Signed in/,
  });
  fireEvent.click(spo);
  expect(
    await screen.findByText(messages.votingCenter.failed.body),
  ).toBeVisible();
  expect(screen.getByRole('menu')).toBeVisible();
  expect(state.switchRole).toHaveBeenCalledExactlyOnceWith('spo');
});

test.each(['keyholder', 'stakeholder'])(
  'does not describe %s as voting',
  async (role) => {
    state.connected = true;
    state.session.mockResolvedValue({ role, credential: 'fixture' });
    renderUi(<WalletDropdown />);
    const row = within(await open()).getByTestId('wallet-menu-roles');
    await vi.waitFor(() =>
      expect(row).toHaveTextContent(new RegExp(role, 'i')),
    );
    expect(row).not.toHaveTextContent('Voting as');
  },
);

test('the role picker slides up in the menu with voting and survey roles and their state', async () => {
  state.connected = true;
  state.roles.mockResolvedValue([{ role: 'spo', credential: 'pool1fixture' }]);
  state.session.mockResolvedValue({
    role: 'spo',
    credential: 'pool1fixture',
    expiresAt: '2099-01-01T00:00:00Z',
  });
  renderUi(<WalletDropdown />);
  const menu = await open();
  await vi.waitFor(() =>
    expect(within(menu).getByTestId('wallet-menu-roles')).toHaveTextContent(
      'Voting as Stake pool operator',
    ),
  );
  fireEvent.click(within(menu).getByTestId('wallet-menu-roles'));
  const picker = await screen.findByTestId('wallet-role-picker');
  const rows = within(picker)
    .getAllByRole('menuitem')
    .filter((row) => row.dataset.role);
  expect(rows.map((row) => [row.dataset.role, row.dataset.status])).toEqual([
    ['stakeholder', 'available'],
    ['drep', 'available'],
    ['spo', 'active'],
    ['committee', 'available'],
    ['keyholder', 'available'],
  ]);
  expect(within(picker).getByText('Cardanizen / Stakeholder')).toBeVisible();
  await expectNoAxeViolations(screen.getByRole('menu'));
  fireEvent.click(rows[3]);
  expect(getRoleMenuState()).toMatchObject({
    signingIn: 'committee',
    menuOpen: false,
  });
  expect(state.openModal).not.toHaveBeenCalled();
});

test.each(['Cardanizen', 'DRep'])(
  'a signed-out visitor choosing %s proves a role without a site login',
  async (role) => {
    renderUi(<WalletDropdown />);
    await open();
    fireEvent.click(await screen.findByTestId('wallet-menu-roles'));
    fireEvent.click(
      await screen.findByRole('menuitem', { name: new RegExp(`^${role}`) }),
    );
    expect(state.openModal).toHaveBeenCalledWith('login', {
      roleFirst: role === 'Cardanizen' ? 'stakeholder' : 'drep',
    });
    expect(getRoleMenuState().afterSignIn).toBeNull();
  },
);

test('a role-only visitor can prove another wallet role without a site login', async () => {
  state.session.mockResolvedValue({
    role: 'delegator',
    credential: 'stake_fixture',
  });
  renderUi(<WalletDropdown />);
  await open();
  await screen.findByText(messages.walletMenu.roleOnly);
  fireEvent.click(await screen.findByTestId('wallet-menu-roles'));
  fireEvent.click(await screen.findByRole('menuitem', { name: /^DRep/ }));
  expect(state.openModal).toHaveBeenCalledWith('login', { roleFirst: 'drep' });
  expect(getRoleMenuState().afterSignIn).toBeNull();
});

test('a signed-out committee member signs in to the role without a wallet', async () => {
  renderUi(<WalletDropdown />);
  await open();
  fireEvent.click(await screen.findByTestId('wallet-menu-roles'));
  fireEvent.click(
    await screen.findByRole('menuitem', { name: /Committee member/ }),
  );
  expect(state.openModal).not.toHaveBeenCalled();
  expect(getRoleMenuState().signingIn).toBe('committee');
});

test('any page can open the wallet menu on its role picker, and Back returns to the menu', async () => {
  state.connected = true;
  renderUi(<WalletDropdown />);
  act(() => openWalletMenu('roles'));
  const picker = await screen.findByTestId('wallet-role-picker');
  fireEvent.click(within(picker).getByRole('menuitem', { name: /Back/ }));
  expect(await screen.findByTestId('wallet-menu-roles')).toBeVisible();
  expect(screen.queryByTestId('wallet-role-picker')).not.toBeInTheDocument();
});

test('role sign-out names its all-role scope before clearing the sessions', async () => {
  state.session.mockResolvedValue({ role: 'drep', credential: 'drep1voter' });
  state.roles.mockResolvedValue([
    { role: 'drep', credential: 'drep1voter' },
    { role: 'spo', credential: 'pool1fixture' },
  ]);
  renderUi(<WalletDropdown />);
  await open();
  await screen.findByText(messages.walletMenu.roleOnly);
  fireEvent.click(await screen.findByTestId('wallet-menu-roles'));
  fireEvent.click(
    await screen.findByRole('menuitem', {
      name: 'Sign out of all roles',
    }),
  );
  await vi.waitFor(() => expect(state.endRole).toHaveBeenCalledOnce());
});

test('a verified voting role gets a signed-in menu without granting site account access', async () => {
  state.session.mockResolvedValue({ role: 'drep', credential: 'drep1voter' });
  renderUi(<WalletDropdown />);
  await open();
  expect(await screen.findByText(messages.walletMenu.roleOnly)).toBeVisible();
  expect(
    screen.getByRole('menuitem', { name: messages.walletMenu.votingCenter }),
  ).toBeVisible();
  expect(
    screen.queryByRole('menuitem', { name: 'Connect wallet' }),
  ).not.toBeInTheDocument();
  fireEvent.click(
    screen.getByRole('menuitem', { name: messages.walletMenu.signInSite }),
  );
  expect(state.openModal).toHaveBeenCalledExactlyOnceWith('login');
  expect(getRoleMenuState().afterSignIn).toBe('main');
});

describe('own ADA Handle in the account menus', () => {
  // Lookups are only sent for the configured network, Preview under test.
  const first =
    'stake_test1uqfirstwallet0000000000000000000000000000000000000000';
  const second =
    'stake_test1uqsecondwallet000000000000000000000000000000000000000';
  const lookups = vi.fn();
  const found = (handle: string) => ({
    handle,
    kind: 'handle',
    checkedAt: '2026-12-18T10:00:00.000Z',
  });
  const answer = (results: Record<string, unknown>) =>
    Response.json({ results, pending: [] });
  const menus = () => (
    <MenuTestProviders>
      <Dropdown />
      <MobileMenuAccount onNavigate={vi.fn()} />
    </MenuTestProviders>
  );
  const rerendered = () => (
    <NextIntlClientProvider locale="en" messages={messages}>
      {menus()}
    </NextIntlClientProvider>
  );
  beforeEach(() => {
    resetVisibleAdaHandleCache();
    Object.assign(state, { connected: true, stake: first });
    lookups.mockReset();
    vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) =>
      String(input).endsWith('/handles/lookup')
        ? lookups(JSON.parse(String(init?.body)).addresses)
        : reviewApi(input, init),
    );
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(private callback: (entries: unknown[]) => void) {}
        observe(target: Element) {
          this.callback([{ target, isIntersecting: true }]);
        }
        disconnect() {}
      },
    );
  });

  test('desktop and mobile heads show the handle on the Address line above the address', async () => {
    lookups.mockResolvedValue(answer({ [first]: found('hopper') }));
    renderUi(menus());
    const menu = await open();
    const chip = await within(menu).findByTitle('$hopper');
    const address = within(menu).getByTitle(first);
    expect(
      within(menu).getByText('Address').compareDocumentPosition(chip) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      chip.compareDocumentPosition(address) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(chip.closest('a, button, [role=menuitem]')).toBeNull();
    expect(screen.getAllByTitle('$hopper')).toHaveLength(2);
    expect(screen.getAllByTitle(first)).toHaveLength(2);
    expect(lookups).toHaveBeenCalledTimes(1);
    expect(lookups).toHaveBeenCalledWith([first]);
    expect(
      within(menu).getByRole('menuitem', { name: 'My voter page' }),
    ).toHaveAttribute('href', '/en/voters/drep1voter');
  });

  test.each([
    ['Hide', false],
    ['a missing handle', true],
  ])('keeps the address and its label with %s', async (_case, shown) => {
    state.showHandles = shown;
    lookups.mockResolvedValue(answer({ [first]: null }));
    renderUi(menus());
    const menu = await open();
    await act(() => new Promise((resolve) => setTimeout(resolve, 60)));
    expect(lookups).toHaveBeenCalledTimes(shown ? 1 : 0);
    expect(screen.queryByText(/^ADA Handle \$/)).toBeNull();
    expect(within(menu).getByText('Address')).toBeVisible();
    expect(within(menu).getByTitle(first)).toBeVisible();
  });

  test('a wallet switched during the lookup never shows the earlier wallet handle', async () => {
    let finishFirst!: (response: Response) => void;
    lookups
      .mockReturnValueOnce(
        new Promise<Response>((resolve) => (finishFirst = resolve)),
      )
      .mockResolvedValue(answer({ [second]: found('second') }));
    const view = renderUi(menus());
    await open();
    await waitFor(() => expect(lookups).toHaveBeenCalledWith([first]));

    state.stake = second;
    view.rerender(rerendered());
    expect((await screen.findAllByTitle('$second'))[0]).toBeVisible();
    await act(async () => finishFirst(answer({ [first]: found('hopper') })));
    expect(screen.queryByTitle('$hopper')).toBeNull();
    expect(screen.getAllByTitle(second)[0]).toBeVisible();
    expect(lookups).toHaveBeenLastCalledWith([second]);
  });
});
