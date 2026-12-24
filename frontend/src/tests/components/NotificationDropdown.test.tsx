import { act, fireEvent, screen, within } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import { createAgent } from '@ui-sdk/react/agent';
import NotificationDrawer from '@/components/molecules/NotificationDrawer';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import german from '../../../messages/de.json';
import { notificationLanguageKey } from '@/hooks/notificationSession';
import { renderUi, expectNoAxeViolations } from './ui/helpers';
import type { GovernanceSession } from '@/auth/governanceSession';
import type { Notification } from '../../../types/commonTypes';

const state = vi.hoisted(() => ({
  recipient: '12',
  signedIn: true,
  loading: false,
  error: false,
  notifications: [] as Notification[],
  governance: null as GovernanceSession | null,
  votingItems: [] as Notification[],
  votingFetching: false,
  votingRefetch: vi.fn(),
  votingMark: vi.fn(),
  refetch: vi.fn(),
  read: vi.fn(),
  unread: vi.fn(),
  openModal: vi.fn(),
  alert: vi.fn(),
  follows: [] as { drep: string; name?: string | null }[],
  follow: vi.fn(),
  chats: {} as Record<string, object>,
}));
vi.mock('@/services/requests/getDRepMetadata', () => ({
  getDRepMetadata: vi.fn().mockResolvedValue(null),
}));
const renderDrawer = (
  locale = 'en',
  catalog?: typeof german,
  client = new QueryClient(),
) =>
  renderUi(
    <QueryClientProvider client={client}>
      <NotificationDrawer />
    </QueryClientProvider>,
    locale,
    catalog,
  );
vi.mock('@/hooks/useChatNotifications', async (original) => ({
  ...(await original<typeof import('@/hooks/useChatNotifications')>()),
  useChatNotifications: (_session: unknown, channel: string) => ({
    data: state.chats[channel] ?? { enabled: false },
    isPending: false,
    isError: false,
    refetch: vi.fn(),
  }),
  updateChatNotifications: vi.fn(),
}));
vi.mock('@/context/globalContext', () => ({
  useWallet: () => ({
    wallet: { isConnected: state.signedIn },
    user: {
      signatureData: {
        currentSignatureId: state.signedIn ? state.recipient : undefined,
      },
    },
  }),
  useModals: () => ({ openModal: state.openModal }),
  ModalType: { LOGIN: 'login' },
}));
vi.mock('@/context/globalNotificationContext', () => ({
  useGlobalNotifications: () => ({ addErrorAlert: state.alert }),
}));
vi.mock('@/hooks/useGetUserNotificationQuery', () => ({
  useGetUserNotificationQuery: () => ({
    notifications: state.notifications,
    loading: state.loading,
    isError: state.error,
    refetch: state.refetch,
  }),
}));
vi.mock('@/services/requests/postNotificationRequests', () => ({
  postMarkNotificationAsRead: state.read,
  postMarkNotificationAsUnread: state.unread,
}));
vi.mock(
  '@/components/votingCenter/useVotingCenter',
  async (importOriginal) => ({
    ...(await importOriginal<
      typeof import('@/components/votingCenter/useVotingCenter')
    >()),
    useVerifiedRoles: () => ({ data: [], isPending: false }),
    useGovernanceSession: () => ({
      data: state.governance,
      refetch: async () => ({ data: state.governance }),
    }),
  }),
);
vi.mock('@/hooks/useVotingCenterNotifications', () => ({
  useVotingCenterNotifications: () => ({
    data: state.governance ? state.votingItems : [],
    isPending: false,
    isFetching: state.votingFetching,
    refetch: state.votingRefetch,
  }),
  markVotingCenterNotification: state.votingMark,
}));
vi.mock('@/hooks/useNotificationSubscriptions', () => ({
  useNotificationSubscriptions: () => ({
    data: { enabled: false, items: state.follows },
    isPending: false,
    isError: false,
    refetch: async () => ({}),
  }),
  updateNotificationSubscription: state.follow,
}));
function item(id: number, read = false, archived = false): Notification {
  return {
    id,
    title: `Vote ${id}`,
    message: '**Proposal** voted on',
    createdAt: new Date('2026-11-24T10:00:00Z'),
    type: 'info',
    deletedAt: null,
    isPersistent: false,
    recipient: '12',
    isRead: read,
    isArchived: archived,
  };
}
async function open(name = 'Notifications') {
  const trigger = await screen.findByRole('button', {
    name: new RegExp(`^${name}`),
  });
  await act(async () => fireEvent.click(trigger));
  return screen.findByRole('dialog', { name });
}
beforeEach(() => {
  vi.clearAllMocks();
  Object.assign(state, {
    recipient: '12',
    signedIn: true,
    loading: false,
    error: false,
    notifications: [],
    governance: null,
    votingItems: [],
    votingFetching: false,
    follows: [],
    chats: {},
  });
  state.read.mockResolvedValue(undefined);
  state.unread.mockResolvedValue(undefined);
  state.refetch.mockResolvedValue({});
});
test('signed out ignores cached data and opens the existing login modal', async () => {
  state.signedIn = false;
  state.notifications = [item(1)];
  renderDrawer();
  const panel = await open();
  expect(
    within(panel).getByText('Connect your wallet to see notifications.'),
  ).toBeVisible();
  expect(within(panel).queryByText('Vote 1')).not.toBeInTheDocument();
  fireEvent.click(
    within(panel).getByRole('button', { name: 'Connect wallet' }),
  );
  expect(state.openModal).toHaveBeenCalledWith('login');
});
test.each([
  [true, false, 'Loading notifications…'],
  [false, true, 'We could not load notifications'],
])('query state renders truthfully (%s, %s)', async (loading, error, text) => {
  Object.assign(state, { loading, error, notifications: [item(1)] });
  renderDrawer();
  const panel = await open();
  expect(within(panel).getByText(text)).toBeVisible();
  expect(within(panel).queryByText('Vote 1')).not.toBeInTheDocument();
  if (error) {
    fireEvent.click(within(panel).getByRole('button', { name: 'Try again' }));
    expect(state.refetch).toHaveBeenCalledTimes(1);
  }
});
test('an all-read inbox keeps read items reachable so they can be marked unread', async () => {
  state.notifications = [item(1, true), item(2, false, true)];
  renderDrawer();
  const panel = await open();
  expect(within(panel).getByText('You’re all caught up')).toBeVisible();
  expect(within(panel).getByText('Vote 1')).toBeVisible();
  expect(within(panel).queryByText('Vote 2')).not.toBeInTheDocument();
  expect(
    within(panel).queryByRole('button', { name: 'Mark all read' }),
  ).not.toBeInTheDocument();
  await act(async () => {
    fireEvent.click(
      within(panel).getByRole('button', { name: 'Mark Vote 1 as unread' }),
    );
  });
  expect(state.unread).toHaveBeenCalledWith({ notificationId: '1' });
});
test.each([[], [item(1, true)], [item(1, false, true)]])(
  'empty, all-read and archived-only inboxes show the designed empty state',
  async (...args) => {
    state.notifications = args as Notification[];
    renderDrawer();
    const panel = await open();
    expect(within(panel).getByText('You’re all caught up')).toBeVisible();
    expect(
      within(panel).queryByRole('button', { name: 'Mark all read' }),
    ).not.toBeInTheDocument();
  },
);
test('badge counts unread non-archived items and mark-all only writes those records', async () => {
  state.notifications = [item(1), item(2, true), item(3, false, true), item(4)];
  renderDrawer();
  const panel = await open();
  expect(
    screen.getByRole('button', { name: 'Notifications, 2 unread' }),
  ).toBeVisible();
  expect(within(panel).queryByText('Vote 3')).not.toBeInTheDocument();
  expect(within(panel).getByText('Vote 2')).toBeVisible();
  await act(async () => {
    fireEvent.click(
      within(panel).getByRole('button', { name: 'Mark all read' }),
    );
  });
  expect(state.read.mock.calls).toEqual([
    [{ notificationId: '1' }],
    [{ notificationId: '4' }],
  ]);
  expect(state.refetch).toHaveBeenCalledTimes(1);
});
test('a partial mark-all failure refetches successes and exposes a retryable error', async () => {
  state.notifications = [item(1), item(2)];
  state.read.mockRejectedValueOnce(new Error('offline'));
  renderDrawer();
  const panel = await open();
  await act(async () => {
    fireEvent.click(
      within(panel).getByRole('button', { name: 'Mark all read' }),
    );
  });
  expect(state.refetch).toHaveBeenCalledTimes(1);
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'We could not update notifications. Try again.',
  );
  expect(state.alert).toHaveBeenCalledTimes(1);
  expect(
    within(panel).getByRole('button', { name: 'Mark all read' }),
  ).not.toHaveAttribute('aria-disabled', 'true');
});
test('individual read and unread buttons retain their existing endpoints', async () => {
  state.notifications = [item(1), item(2, true)];
  renderDrawer();
  const panel = await open();
  await act(async () => {
    fireEvent.click(
      within(panel).getByRole('button', { name: 'Mark Vote 2 as unread' }),
    );
  });
  expect(state.unread).toHaveBeenCalledWith({ notificationId: '2' });
  await act(async () => {
    fireEvent.click(
      within(panel).getByRole('button', { name: 'Mark Vote 1 as read' }),
    );
  });
  expect(state.read).toHaveBeenCalledWith({ notificationId: '1' });
});
test('preserves message line breaks while loading Markdown and after a chunk failure', async () => {
  vi.resetModules();
  const chunk = Promise.withResolvers<typeof import('react-markdown')>();
  const loadMarkdown = vi.fn(() => chunk.promise);
  vi.doMock('react-markdown', loadMarkdown);

  try {
    const { default: DrawerWithPendingMarkdown } =
      await import('@/components/molecules/NotificationDrawer');
    const message = 'Proposal update\n\n- Review the draft\n- Cast your vote';
    state.notifications = [{ ...item(1), message }];
    renderUi(<DrawerWithPendingMarkdown />);
    expect(loadMarkdown).not.toHaveBeenCalled();
    const panel = await open();
    const fallback = () =>
      within(panel).getByText(
        (_, node) => node?.textContent === message && node.tagName === 'P',
      );
    const loadingFallback = fallback();
    expect(loadingFallback).toBeVisible();
    expect(loadingFallback).toHaveClass('whitespace-pre-wrap');
    expect(loadMarkdown).toHaveBeenCalledTimes(1);

    await act(async () => {
      chunk.reject(new Error('Markdown chunk unavailable'));
      await chunk.promise.catch(() => undefined);
    });
    expect(fallback()).not.toBe(loadingFallback);
    expect(fallback()).toBeVisible();
    expect(fallback()).toHaveClass('whitespace-pre-wrap');
    expect(
      within(panel).getByRole('button', { name: 'Mark Vote 1 as read' }),
    ).toBeEnabled();
  } finally {
    vi.doUnmock('react-markdown');
  }
});

test('opening the inbox renders Markdown without enabling raw HTML or script URLs', async () => {
  state.notifications = [
    {
      ...item(1),
      message:
        '[Read more](/en) <img src=x onerror=alert(1)> [unsafe](javascript:alert(1))',
    },
  ];
  renderDrawer();
  expect(screen.queryByRole('link', { name: 'Read more' })).toBeNull();
  const panel = await open();
  expect(
    await within(panel).findByRole('link', { name: 'Read more' }),
  ).toHaveAttribute('href', '/en');
  expect(panel.querySelector('img')).toBeNull();
  expect(panel.querySelector('a[href^="javascript:"]')).toBeNull();
});
const agent = createAgent();
test('notification panel is named, agent-operable and has no automated accessibility violations', async () => {
  renderDrawer();
  await act(async () => {
    const ref = agent
      .snapshot()
      .find(
        (c) =>
          !c.offPage &&
          c.component === 'popover' &&
          c.label === 'Notifications',
      )!.ref;
    const result = await agent.act({ steps: [{ ref, action: 'open' }] });
    expect(result.ok, result.error?.message).toBe(true);
  });
  await expectNoAxeViolations(
    screen.getByRole('dialog', { name: 'Notifications' }),
  );
});

test('a connected session without recipient identity cannot query an arbitrary inbox or be shown as signed out', async () => {
  state.recipient = '';
  state.notifications = [item(1)];
  renderDrawer();
  const panel = await open();
  expect(within(panel).getByRole('alert')).toHaveTextContent(
    'Notifications are unavailable for this session.',
  );
  expect(screen.getByRole('button', { name: 'Notifications' })).toBeVisible();
  expect(
    within(panel).queryByRole('button', { name: 'Connect wallet' }),
  ).not.toBeInTheDocument();
  expect(
    within(panel).queryByRole('button', { name: 'Try again' }),
  ).not.toBeInTheDocument();
  expect(state.refetch).not.toHaveBeenCalled();
});

test('a Voting Center session alone sees its notice and uses its own mark-read endpoint', async () => {
  state.signedIn = false;
  state.governance = {
    role: 'drep',
    credential: 'drep1',
    expiresAt: '2027-01-01T00:00:00Z',
  };
  state.votingItems = [
    {
      ...item(99),
      epoch: 612,
      title: 'Your sponsored transactions are used up',
    },
  ];
  renderDrawer();
  const panel = await open();
  expect(within(panel).getByText(/epoch 612/i)).toBeVisible();
  await act(async () => {
    fireEvent.click(
      within(panel).getByRole('button', {
        name: /Mark Your sponsored transactions are used up as read/i,
      }),
    );
  });
  expect(state.votingMark).toHaveBeenCalledWith(
    99,
    true,
    expect.objectContaining({ role: state.governance?.role }),
  );
  expect(state.read).not.toHaveBeenCalled();
  expect(state.votingRefetch).toHaveBeenCalled();
});

test('a background refetch keeps Voting Center notices and the unread badge on screen', async () => {
  state.signedIn = false;
  state.governance = {
    role: 'drep',
    credential: 'drep1',
    expiresAt: '2027-01-01T00:00:00Z',
  };
  state.votingFetching = true;
  state.votingItems = [{ ...item(99), title: 'Still here' }];
  renderDrawer();
  const panel = await open();
  expect(within(panel).getByText('Still here')).toBeVisible();
  expect(
    within(panel).queryByText('Loading notifications…'),
  ).not.toBeInTheDocument();
});

const lido = `drep1${'a'.repeat(51)}`;
const delegator = {
  role: 'delegator',
  credential: 'stake1owner',
  delegatedTo: lido,
  drepName: 'Lido Nation',
} as GovernanceSession;
const followedVote = (id: number, choice: string): Notification => ({
  ...item(id),
  title: 'A DRep you follow voted',
  message: `${lido} voted ${choice} on ${String(id).repeat(64)}#0.`,
});

test('folds a run of votes by one DRep into a named group with each choice and action', async () => {
  state.signedIn = false;
  state.governance = delegator;
  state.votingItems = [followedVote(1, 'Yes'), followedVote(2, 'Abstain')];
  state.votingMark.mockResolvedValue(undefined);
  state.votingRefetch.mockResolvedValue({});
  const { container } = renderDrawer();
  const panel = await open();
  const group = within(panel).getByRole('button', {
    name: /Lido Nation voted on 2 actions/,
  });
  expect(group).toHaveAttribute('aria-expanded', 'true');
  expect(within(panel).queryByText(lido)).not.toBeInTheDocument();
  expect(
    within(panel).getByRole('link', { name: '11111111…111111#0' }),
  ).toHaveAttribute(
    'href',
    expect.stringMatching(/\/cardano-governance-actions\/1{64}%230$/),
  );
  expect(within(panel).getAllByText('Abstain')).toHaveLength(2);
  await expectNoAxeViolations(container);
  await act(async () => {
    fireEvent.click(
      within(panel).getAllByRole('button', {
        name: 'Mark A DRep you follow voted as read',
      })[0],
    );
  });
  expect(state.votingMark).toHaveBeenCalledWith(
    1,
    true,
    expect.objectContaining({ role: state.governance?.role }),
  );
  fireEvent.click(group);
  expect(group).toHaveAttribute('aria-expanded', 'false');
  expect(
    within(panel).queryByRole('link', { name: '11111111…111111#0' }),
  ).not.toBeInTheDocument();
});

test.each([
  [
    { connected: true, failed: 2 },
    'Emails are not arriving. 2 alerts were not sent.',
  ],
  [
    { connected: false, failed: 0, disabled: 'bounced' },
    'Email alerts are off: your address no longer accepts our mail.',
  ],
])(
  'email trouble shows in the inbox with a way to fix it',
  async (email, text) => {
    state.governance = {
      role: 'drep',
      credential: 'drep1owner',
    } as GovernanceSession;
    state.chats = { email: { enabled: true, ...email } };
    renderDrawer();
    const panel = await open();
    const alert = await within(panel).findByText(text);
    expect(alert.closest('a')).toHaveAttribute(
      'href',
      expect.stringContaining('/notifications/settings'),
    );
  },
);
test('an empty inbox with nothing followed offers the delegated DRep and follows it', async () => {
  state.signedIn = false;
  state.governance = delegator;
  state.follow.mockImplementation(async () => {
    state.follows = [{ drep: lido }];
  });
  const client = new QueryClient();
  client.setQueryData(notificationLanguageKey(delegator), null);
  renderDrawer('en', undefined, client);
  const panel = await open();
  expect(within(panel).getByText('Nothing to show yet')).toBeVisible();
  await act(async () => {
    fireEvent.click(
      within(panel).getByRole('button', { name: 'Follow Lido Nation' }),
    );
  });
  expect(state.follow).toHaveBeenCalledWith(lido, false, delegator, 'en');
  expect(client.getQueryData(notificationLanguageKey(delegator))).toBe('en');
  expect(
    within(panel).getByText('You are following Lido Nation'),
  ).toBeVisible();
});

test('an empty inbox with followed DReps says how many are followed', async () => {
  state.signedIn = false;
  state.governance = delegator;
  state.follows = [{ drep: lido }, { drep: `drep1${'b'.repeat(51)}` }];
  renderDrawer();
  const panel = await open();
  expect(within(panel).getByText('You’re all caught up')).toBeVisible();
  expect(within(panel).getByText(/Following 2 DReps\./)).toBeVisible();
  expect(
    within(panel).queryByRole('button', { name: /^Follow/ }),
  ).not.toBeInTheDocument();
});

test('names a followed DRep you are not delegated to by its given name', async () => {
  const other = `drep1${'c'.repeat(51)}`;
  state.signedIn = false;
  state.governance = delegator;
  state.follows = [{ drep: other, name: 'Ada Ballot' }];
  state.votingItems = [
    {
      ...item(7),
      title: 'A DRep you follow voted',
      message: `${other} voted Yes on ${'7'.repeat(64)}#0.`,
    },
  ];
  renderDrawer();
  const panel = await open();
  expect(within(panel).getAllByText('Ada Ballot').length).toBeGreaterThan(0);
  expect(within(panel).queryByText(/drep1cccc/)).not.toBeInTheDocument();
});

test('shows the DRep name and action title a followed-vote notice was written with', async () => {
  const other = `drep1${'d'.repeat(51)}`;
  const ref = `${'8'.repeat(64)}#0`;
  state.signedIn = false;
  state.governance = delegator;
  state.follows = [{ drep: other }];
  state.votingItems = [
    {
      ...item(8),
      title: 'A DRep you follow voted',
      message: `Grace Ledger voted No on “Fund the \\*bridge\\*”.\n\n[Open the action](/cardano-governance-actions/${encodeURIComponent(ref)})`,
      followedDrep: other,
      followedAction: ref,
    },
  ];
  renderDrawer();
  const panel = await open();
  expect(within(panel).getAllByText('Grace Ledger').length).toBeGreaterThan(0);
  const link = within(panel).getByRole('link', { name: 'Fund the *bridge*' });
  expect(link).toHaveAttribute(
    'href',
    expect.stringContaining(
      `/cardano-governance-actions/${encodeURIComponent(ref)}`,
    ),
  );
  expect(within(panel).queryByText(/drep1dddd/)).not.toBeInTheDocument();
});

test('an epoch report lists its figures and the waiting actions, each with its link', async () => {
  const action = (title: string, left: number, id: string) => ({
    text: 'action',
    values: { title, type: 'info', left },
    links: { action: `/voting-center/actions/${id}` },
  });
  state.notifications = [
    {
      ...item(1),
      title: 'Your report for epoch 610',
      content: {
        kind: 'epochReport',
        values: {
          epoch: 610,
          previous: 609,
          power: '₳1.5M',
          trend: 'moved',
          change: '+₳20k',
        },
        links: { open: '/dreps/drep1' },
        lines: [
          {
            text: 'activity',
            values: { voted: 2, eligible: 8, covered: 5, rate: 63 },
          },
          { text: 'notKnownHere', values: {} },
        ],
        items: {
          list: [action('Fund *it*', 0, 'x'), action('', 2, 'y')],
          hidden: 3,
          all: '/voting-center',
        },
      },
    },
  ];
  renderDrawer();
  const panel = await open('Notifications');
  expect(within(panel).getByText('Your report for epoch 610')).toBeVisible();
  const [report] = within(panel)
    .getAllByRole('list')
    .filter((list) => list.textContent?.startsWith('Votes'));
  expect(
    within(report)
      .getAllByRole('listitem')
      .map((line) => line.textContent),
  ).toEqual([
    'Votes: cast on 2 actions in epoch 610. You have voted on 5 of the 8 actions open then (63%)',
    'Closes at the end of this epoch: Fund *it*',
    '2 epochs left: Info action',
    'See all: 3 more actions',
  ]);
  const href = (name: string) =>
    within(panel).getByRole('link', { name }).getAttribute('href');
  expect(href('Fund *it*')).toMatch(/\/voting-center\/actions\/x$/);
  expect(href('Info action')).toMatch(/\/voting-center\/actions\/y$/);
  expect(href('See all: 3 more actions')).toMatch(/\/voting-center$/);
  expect(href('See your DRep page')).toMatch(/\/dreps\/drep1$/);
});

test('a stored notice reads in the visitor’s language, links and all; a text-only one as stored', async () => {
  const drep = `drep1${'q'.repeat(52)}`;
  const action = `${'a'.repeat(64)}#0`;
  state.notifications = [
    {
      ...item(1),
      title: 'New action to vote on',
      content: {
        kind: 'newAction',
        values: { title: 'Fund *it* <b>', type: 'hard_fork', epoch: 612 },
        links: { open: '/voting-center/actions/x' },
      },
    },
    {
      ...item(2),
      title: 'New Comment',
      content: {
        kind: 'noteComment',
        values: {},
        links: { voter: '/voters/stake1', note: 'javascript:alert(1)' },
      },
    },
    {
      ...item(3),
      title: 'A DRep you follow voted',
      followedDrep: drep,
      followedAction: action,
      content: {
        kind: 'followedVote',
        values: { drep: 'Ada', vote: 'No', action, titled: 'yes', title: 'T' },
        links: { open: '/cardano-governance-actions/x' },
      },
    },
    { ...item(4), title: 'Stored title', message: 'Stored text' },
    {
      ...item(5),
      title: 'Newer title',
      message: 'Newer text',
      content: { kind: 'notKnownHere', values: {} },
    },
  ];
  renderDrawer('de', german);
  const panel = await open('Benachrichtigungen');
  expect(within(panel).getByText('Neue Aktion zur Abstimmung')).toBeVisible();
  expect(
    within(panel).getByText(
      '„Fund *it* <b>“, ein Hard Fork, endet am Ende von Epoche 612.',
    ),
  ).toBeVisible();
  expect(within(panel).getByRole('link', { name: 'Öffnen' })).toHaveAttribute(
    'href',
    '/de/voting-center/actions/x',
  );
  expect(
    within(panel).getByRole('button', {
      name: 'Neue Aktion zur Abstimmung als gelesen markieren',
    }),
  ).toBeVisible();
  expect(within(panel).getByText('Neuer Kommentar')).toBeVisible();
  expect(
    within(panel).getByRole('link', { name: 'abstimmende Person' }),
  ).toHaveAttribute('href', '/de/voters/stake1');
  expect(within(panel).queryByRole('link', { name: 'Notiz' })).toBeNull();
  expect(within(panel).getByText('Nein')).toBeVisible();
  expect(within(panel).getByText('Ada')).toBeVisible();
  expect(within(panel).getByText('Stored title')).toBeVisible();
  expect(await within(panel).findByText('Stored text')).toBeVisible();
  expect(within(panel).getByText('Newer title')).toBeVisible();
  await expectNoAxeViolations(panel);
});
