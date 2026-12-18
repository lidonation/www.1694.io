import { setDraftOwner } from '@/lib/accountDrafts';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { beforeEach, expect, test, vi } from 'vitest';
import { createAgent } from '@ui-sdk/react/agent';
import { SliderMenu } from '@/components/organisms/SliderMenu';
import { AccountMenuProvider } from '@/context/accountMenuContext';
import { expectNoAxeViolations } from './ui/helpers';
import messages from '../../../messages/en.json';

// Rendered without a query client: no Review item.
vi.mock('@/components/review/ReviewMenuEntry', async (original) => ({
  ...(await original<object>()),
  useReviewMenu: () => null,
}));

const claim = vi.hoisted(() => ({
  value: { matches: false, canClaim: false, drepId: '' },
}));
vi.mock('@/hooks/useSessionDrepClaim', () => ({
  useSessionDrepClaim: () => claim.value,
}));

const state = vi.hoisted(() => ({
  path: '/de',
  connected: false,
  connecting: false,
  profiles: [] as { claimedDRepBech32: string }[],
  notifications: [] as {
    id: number;
    title: string;
    message: string;
    isRead: boolean;
    isArchived: boolean;
  }[],
  provider: 'hot_wallet',
  setUserInfo: vi.fn(),
  saved: true,
  notificationsLoading: false,
  notificationsError: false,
  refetch: vi.fn(),
  replace: vi.fn(),
  openModal: vi.fn(),
  requestSignIn: vi.fn(),
  disconnect: vi.fn(),
  retry: vi.fn(),
}));
vi.mock('next/navigation', async (original) => ({
  ...(await original<object>()),
  usePathname: () => state.path,
  useParams: () => ({ locale: 'de' }),
  useRouter: () => ({
    replace: state.replace,
    push: vi.fn(),
    prefetch: vi.fn(),
  }),
}));
vi.mock('@/context/authContext', () => ({
  useAuth: () => ({
    isAuthenticated: state.connected,
    requestSignIn: state.requestSignIn,
  }),
}));
vi.mock('@/context/globalContext', () => ({
  useWallet: () => ({
    wallet: {
      isConnected: state.connected,
      isConnecting: state.connecting,
      stakeKeyBech32: 'stake1test',
    },
    user: {
      signatureData: { currentSignatureId: 'sig1' },
      dRepProfilesClaimed: state.profiles,
    },
    activeWallet: state.provider,
    setUserInfo: state.setUserInfo,
    disconnectWallet: state.disconnect,
  }),
  useModals: () => ({ openModal: state.openModal }),
  ModalType: { LOGIN: 'login' },
}));
vi.mock('@/hooks/useTheme', () => ({
  useTheme: () => ({
    isSaved: state.saved,
    retry: state.retry,
  }),
}));
vi.mock('@/hooks/useGetUserNotificationQuery', () => ({
  useGetUserNotificationQuery: () => ({
    notifications: state.notifications,
    loading: state.notificationsLoading,
    isError: state.notificationsError,
    refetch: state.refetch,
  }),
}));
vi.mock('@/hooks/useGetVoterClaimedProfilesQuery', () => ({
  useGetVoterClaimedProfilesQuery: () => ({
    claimedProfiles: state.profiles,
    isClaimedProfilesLoading: false,
    fetchError: null,
  }),
}));
vi.mock('@/hooks/useProfileOwnership', () => ({
  useProfileOwnership: () => ({
    state: state.profiles.length ? 'owner-claimed' : 'not-owner',
    isOwner: !!state.profiles.length,
    retry: vi.fn(),
  }),
}));
vi.mock('@/hooks/useGetDRepMetadataQuery', () => ({
  useGetDRepMetadataQuery: (id: string) => ({
    metadata: { body: { givenName: id } },
  }),
}));
const agent = createAgent();
const view = () =>
  render(
    <NextIntlClientProvider locale="de" messages={messages}>
      <AccountMenuProvider>
        <SliderMenu />
      </AccountMenuProvider>
    </NextIntlClientProvider>,
  );
const settle = () =>
  act(() => new Promise((resolve) => setTimeout(resolve, 40)));
async function open() {
  const trigger = screen.getByRole('button', { name: 'Menu' });
  act(() => trigger.focus());
  fireEvent.click(trigger);
  await settle();
  return trigger;
}
beforeEach(() => {
  claim.value = { matches: false, canClaim: false, drepId: '' };
  setDraftOwner('stake1wallet', 1);
  vi.clearAllMocks();
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  state.path = '/de';
  state.connected = false;
  state.connecting = false;
  state.saved = true;
  state.profiles = [];
  state.notificationsLoading = false;
  state.notificationsError = false;
  state.notifications = [];
  state.provider = 'hot_wallet';
  state.disconnect.mockResolvedValue(undefined);
  localStorage.clear();
});

test('modal has a Home icon named once, canonical ordered localized links and secondary links', async () => {
  view();
  await open();
  const dialog = screen.getByRole('dialog', { name: 'Menu' });
  expect(dialog).toHaveAttribute('aria-modal', 'true');
  const nav = within(dialog).getByRole('navigation', {
    name: 'Main navigation',
  });
  fireEvent.click(within(nav).getByRole('button', { name: 'Proposals' }));
  if (
    within(nav)
      .getByRole('button', { name: 'Learn' })
      .getAttribute('aria-expanded') !== 'true'
  )
    fireEvent.click(within(nav).getByRole('button', { name: 'Learn' }));
  await settle();
  const links = within(nav).getAllByRole('link');
  expect(links.map((link) => link.getAttribute('href'))).toEqual([
    '/de',
    '/de/dreps/list',
    '/de/cardano-governance-proposals',
    '/de/cardano-governance-actions',
    '/de/cardano-governance-surveys',
    '/de/analytics',
    '/de/cardano-governance-pulse',
    '/de/dreps',
    '/de/learn/cip-1694',
    '/de/learn/cardano-governance-constitution',
    '/de/cardano-mbos-groups',
    '/de/cardano-treasury-funded-entities',
  ]);
  const home = within(nav).getByRole('link', { name: 'Home' });
  expect(home).toHaveAttribute('aria-current', 'page');
  expect(home.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
  expect(within(nav).getByText('More on 1694.io')).toBeVisible();
  expect(
    links.some((link) =>
      /\/proposals|\/dreps\/notes/.test(link.getAttribute('href')!),
    ),
  ).toBe(false);
  await expectNoAxeViolations(dialog);
});

test('Escape and Close return focus, and opening again still closes on the current link', async () => {
  view();
  const trigger = await open();
  fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
  await settle();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(trigger).toHaveFocus();
  await open();
  fireEvent.click(
    within(screen.getByRole('dialog')).getByRole('button', { name: 'Close' }),
  );
  await settle();
  expect(trigger).toHaveFocus();
  await open();
  fireEvent.click(screen.getByRole('link', { name: 'Home' }));
  await settle();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

test.each([
  ['/de/cardano-governance-actions/42', 'On chain'],
  ['/de/cardano-governance-surveys', 'Surveys & Polls'],
  ['/de/learn/cardano-governance-constitution', 'Constitution'],
  ['/de/dreps/list', 'DReps'],
  ['/de/dreps/drep1owned', 'DReps'],
  ['/de/dreps', 'About DReps'],
])(
  'opens the current group and marks only the current link at %s',
  async (path, name) => {
    state.path = path;
    view();
    await open();
    const nav = screen.getByRole('navigation');
    expect(within(nav).getByRole('link', { name })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(nav.querySelectorAll('a[aria-current="page"]')).toHaveLength(1);
  },
);

test('an agent can open the dialog, expand groups, and choose language', async () => {
  view();
  await open();
  const entries = agent
    .snapshot()
    .filter((entry) => !entry.offPage && entry.component !== 'more');
  for (const entry of entries) expect(entry.label, entry.ref).toBeTruthy();
  const labels = entries.map((entry) => entry.label);
  for (const label of [
    'Home',
    'DReps',
    'Analytics',
    'Pulse',
    'About DReps',
    'CIP-1694',
    'Constitution',
    'MBOs & Groups',
    'Cardano Entities',
  ])
    expect(labels).toContain(label);
  expect(labels).toContain('Language');
  expect(labels).toContain('Preferences');
  expect(labels).not.toContain('Theme');
  let result;
  const accordion = entries.find((entry) => entry.component === 'accordion');
  expect(accordion).toBeTruthy();
  await act(async () => {
    result = await agent.act({
      steps: [
        {
          ref: accordion!.ref,
          action: 'setValue',
          args: [['proposals', 'learn']],
        },
      ],
    });
  });
  expect(result.ok, result.error?.message).toBe(true);
  expect(screen.getByRole('link', { name: 'Off chain' })).toBeVisible();
  await act(async () => {
    result = await agent.act({
      steps: [{ ref: 'Language', action: 'setValue', args: ['ja'] }],
    });
  });
  expect(result.ok, result.error?.message).toBe(true);
  expect(state.replace).toHaveBeenCalledWith('/ja');
});

test('signed out has one Connect wallet action, opens login and dismisses the drawer', async () => {
  view();
  await open();
  expect(
    screen.getAllByRole('button', { name: 'Connect wallet' }),
  ).toHaveLength(1);
  fireEvent.click(screen.getByRole('button', { name: 'Connect wallet' }));
  await settle();
  expect(state.openModal).toHaveBeenCalledWith('login', { roleFirst: true });
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

test('signed in renders unread count, safe notification text, wallet and non-owner actions', async () => {
  claim.value = { matches: true, canClaim: true, drepId: 'drep1claimable' };
  state.connected = true;
  state.notifications = [
    {
      id: 1,
      title: 'New vote',
      message: '<img src=x onerror=alert(1)>',
      isRead: false,
      isArchived: false,
    },
    {
      id: 2,
      title: 'Read item',
      message: 'Read',
      isRead: true,
      isArchived: false,
    },
    {
      id: 3,
      title: 'Archived',
      message: 'Hidden',
      isRead: false,
      isArchived: true,
    },
  ];
  view();
  await open();
  expect(
    screen.queryByRole('button', { name: 'Connect wallet' }),
  ).not.toBeInTheDocument();
  const notifications = screen.getByRole('button', {
    name: 'Notifications 1 unread',
  });
  expect(screen.getByText('Connected with a wallet')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'My voter page' })).toHaveAttribute(
    'href',
    '/de/voters/stake1test',
  );
  expect(screen.getByRole('link', { name: 'Voting Center' })).toHaveAttribute(
    'href',
    '/de/voting-center',
  );
  expect(screen.getByRole('link', { name: 'Claim my profile' })).toBeVisible();
  expect(
    screen.queryByRole('link', { name: 'Write a note' }),
  ).not.toBeInTheDocument();
  act(() => notifications.focus());
  fireEvent.click(notifications);
  await settle();
  const inbox = screen.getByRole('dialog', { name: 'Notifications' });
  expect(within(inbox).getByText('<img src=x onerror=alert(1)>')).toBeVisible();
  expect(within(inbox).queryByText('Archived')).not.toBeInTheDocument();
  expect(inbox.querySelector('img')).toBeNull();
  fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
  await settle();
  expect(screen.getByRole('dialog', { name: 'Menu' })).toBeInTheDocument();
  expect(notifications).toHaveFocus();
});

test('owner actions use the known profile, initialize existing edit flow, and close', async () => {
  state.connected = true;
  state.profiles = [{ claimedDRepBech32: 'drep1owned' }];
  view();
  await open();
  expect(screen.getByRole('link', { name: 'My DRep profile' })).toHaveAttribute(
    'href',
    '/de/dreps/drep1owned',
  );
  expect(screen.getByRole('link', { name: 'Write a note' })).toHaveAttribute(
    'href',
    '/de/dreps/workflow/notes/new?drep=drep1owned',
  );
  fireEvent.click(screen.getByRole('link', { name: 'Edit profile' }));
  await settle();
  expect(state.setUserInfo).toHaveBeenCalledWith({
    dRepClaimInfo: { dRepIDToClaimBech32: 'drep1owned' },
  });
  // Starting an edit creates no draft: only Save draft writes one.
  expect(localStorage.length).toBe(0);
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

test.each([
  ['hot_wallet', 'Sign out / switch wallet'],
  ['cardano_signer', 'Sign out'],
])(
  'signs out %s through existing session teardown',
  async (provider, label) => {
    state.connected = true;
    state.provider = provider;
    view();
    await open();
    fireEvent.click(screen.getByRole('button', { name: label }));
    await settle();
    expect(state.disconnect).toHaveBeenCalledOnce();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  },
);

test('failed sign-out remains usable and reports the error rather than pretending to sign out', async () => {
  state.connected = true;
  state.disconnect.mockRejectedValueOnce(new Error('denied'));
  view();
  await open();
  fireEvent.click(
    screen.getByRole('button', { name: 'Sign out / switch wallet' }),
  );
  await settle();
  expect(screen.getByRole('alert')).toHaveTextContent(
    'We could not sign you out. Try again.',
  );
  fireEvent.click(
    screen.getByRole('button', { name: 'Sign out / switch wallet' }),
  );
  await settle();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

test('route changes dismiss the modal, including navigation not initiated by its links', async () => {
  const rendered = view();
  await open();
  state.path = '/de/dreps/list';
  rendered.rerender(
    <NextIntlClientProvider locale="de" messages={messages}>
      <AccountMenuProvider>
        <SliderMenu />
      </AccountMenuProvider>
    </NextIntlClientProvider>,
  );
  await settle();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

test.each(['loading', 'error', 'empty'] as const)(
  'notification reader reports %s honestly and remains dismissible',
  async (status) => {
    state.connected = true;
    state.notificationsLoading = status === 'loading';
    state.notificationsError = status === 'error';
    view();
    await open();
    fireEvent.click(screen.getByRole('button', { name: /^Notifications/ }));
    await settle();
    const inbox = screen.getByRole('dialog', { name: 'Notifications' });
    expect(
      within(inbox).getByText(
        {
          loading: 'Loading notifications…',
          error: 'Could not load notifications.',
          empty: 'You’re all caught up.',
        }[status],
      ),
    ).toBeVisible();
    if (status === 'error') {
      fireEvent.click(within(inbox).getByRole('button', { name: 'Retry' }));
      expect(state.refetch).toHaveBeenCalledOnce();
    }
    await expectNoAxeViolations(inbox);
    fireEvent.click(within(inbox).getByRole('button', { name: 'Close' }));
    await settle();
    expect(screen.getByRole('dialog', { name: 'Menu' })).toBeInTheDocument();
  },
);

test('long notification titles retain wrapping in the narrow reader', async () => {
  state.connected = true;
  const title = 'A'.repeat(180);
  state.notifications = [
    { id: 1, title, message: 'Message', isRead: false, isArchived: false },
  ];
  view();
  await open();
  fireEvent.click(screen.getByRole('button', { name: /^Notifications/ }));
  await settle();
  const inbox = screen.getByRole('dialog', { name: 'Notifications' });
  expect(within(inbox).getByRole('heading', { name: title })).toHaveClass(
    'wrap-anywhere',
  );
});

test('mobile profile radio selection retargets owner links and edit handoff without signing out', async () => {
  state.connected = true;
  state.profiles = [
    { claimedDRepBech32: 'profile-one' },
    { claimedDRepBech32: 'profile-two' },
  ];
  view();
  await open();
  const group = screen.getByRole('radiogroup', { name: 'Your profiles' });
  const first = within(group).getByRole('radio', { name: 'profile-one' });
  act(() => first.focus());
  fireEvent.keyDown(first, { key: 'ArrowDown' });
  const second = within(group).getByRole('radio', { name: 'profile-two' });
  expect(second).toHaveAttribute('aria-checked', 'true');
  expect(second).toHaveFocus();
  await expectNoAxeViolations(screen.getByRole('dialog'));
  await act(async () => {
    const result = await agent.act({
      steps: [
        { ref: 'Your profiles', action: 'setValue', args: ['profile-one'] },
      ],
    });
    expect(result.ok, result.error?.message).toBe(true);
  });
  expect(first).toHaveAttribute('aria-checked', 'true');
  await act(async () => {
    const result = await agent.act({
      steps: [
        { ref: 'Your profiles', action: 'setValue', args: ['profile-two'] },
      ],
    });
    expect(result.ok, result.error?.message).toBe(true);
  });

  expect(screen.getByRole('link', { name: 'My DRep profile' })).toHaveAttribute(
    'href',
    '/de/dreps/profile-two',
  );
  expect(screen.getByRole('link', { name: 'Write a note' })).toHaveAttribute(
    'href',
    '/de/dreps/workflow/notes/new?drep=profile-two',
  );
  fireEvent.click(screen.getByRole('link', { name: 'Edit profile' }));
  expect(state.setUserInfo).toHaveBeenCalledWith({
    dRepClaimInfo: { dRepIDToClaimBech32: 'profile-two' },
  });
  expect(state.disconnect).not.toHaveBeenCalled();
});
