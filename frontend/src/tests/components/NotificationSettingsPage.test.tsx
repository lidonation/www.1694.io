import { act, fireEvent, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, expect, test, vi } from 'vitest';
import { NotificationSettingsPage } from '@/components/notifications/NotificationSettingsPage';
import type { GovernanceSession } from '@/auth/governanceSession';
import { governanceSessionKey } from '@/components/votingCenter/useVotingCenter';
import {
  getRoleMenuState,
  resetRoleMenuForTests,
} from '@/components/roles/roleMenu';
import axiosInstance from '@/services/axiosInstance';
import {
  ACCOUNT_SETTINGS,
  notificationRoleSetting,
} from '@/lib/settings/definitions';
import { settings } from '@/lib/settings/service';
import { expectNoAxeViolations, renderUi } from './ui/helpers';

vi.mock('@/services/axiosInstance', () => ({
  default: { get: vi.fn(), post: vi.fn() },
}));

const session: GovernanceSession = {
  role: 'drep',
  credential: 'drep-a',
  expiresAt: '2027-01-01T00:00:00Z',
};
const echo = { role: session.role, credential: session.credential };
const get = vi.mocked(axiosInstance.get);
function telegram(overrides = {}) {
  return {
    ...echo,
    enabled: true,
    connected: true,
    pending: 0,
    failed: 0,
    ...overrides,
  };
}
function successfulResponse(path: string, chat = telegram()) {
  switch (path) {
    case '/auth/governance/session':
      return { data: session };
    case '/voting-center/telegram':
      return { data: chat };
    case '/voting-center/discord':
      return { data: { ...chat, connected: false } };
    case '/voting-center/notification-preferences':
      return {
        data: {
          ...echo,
          events: [
            {
              event: 'new-action',
              channels: { site: true, telegram: true, discord: false },
            },
          ],
        },
      };
    default:
      return {
        data: { ...echo, enabled: true, items: [{ drep: 'drep1abc' }] },
      };
  }
}
function serve(chat: ReturnType<typeof telegram>) {
  get.mockImplementation(async (path) => successfulResponse(path, chat));
}
function responseError(status: number) {
  return Object.assign(new Error('request failed'), {
    isAxiosError: true,
    response: { status, data: {} },
  });
}
function mount(client = new QueryClient()) {
  return renderUi(
    <QueryClientProvider client={client}>
      <main>
        <NotificationSettingsPage />
      </main>
    </QueryClientProvider>,
  );
}

const settingsReads = () =>
  get.mock.calls.filter(([path]) => String(path).startsWith('/voting-center/'));

beforeEach(async () => {
  settings.reset(notificationRoleSetting);
  await settings.resetAll(ACCOUNT_SETTINGS);
  get.mockReset();
  resetRoleMenuForTests();
});

test('shows the on-site inbox, Telegram, Discord, Signal, email and browser channels, and followed DReps', async () => {
  serve(telegram());
  mount();
  expect(
    screen.getByRole('heading', { level: 1, name: 'Notification settings' }),
  ).toBeVisible();
  expect(await screen.findByText('drep1abc')).toBeVisible();
  const channels = screen.getByRole('region', { name: 'Channels' });
  expect(
    [...channels.querySelectorAll('h3')].map((h) => h.textContent),
  ).toEqual([
    'On-site inbox',
    'Telegram',
    'Discord',
    'Signal',
    'Email',
    'Browser',
  ]);
  expect(await screen.findByText('Connected')).toBeVisible();
  expect(screen.queryByTestId('telegram-relink')).toBeNull();
  await expectNoAxeViolations(document.body);
});

test('a DRep switches the epoch report off for one channel', async () => {
  get.mockImplementation(async (path) =>
    path === '/voting-center/notification-preferences'
      ? {
          data: {
            ...echo,
            events: [
              {
                event: 'epoch-report',
                channels: { site: true, telegram: true, discord: true },
              },
            ],
          },
        }
      : successfulResponse(path),
  );
  vi.mocked(axiosInstance.post).mockResolvedValue({ data: undefined });
  mount();
  const toggle = (channel: string) =>
    screen.findByRole('checkbox', {
      name: new RegExp(`^Your report after each epoch.*${channel}`),
    });
  expect(await toggle('Telegram')).toBeChecked();
  fireEvent.click(await toggle('Telegram'));
  expect(await toggle('Telegram')).not.toBeChecked();
  expect(await toggle('On-site')).toBeChecked();
  expect(axiosInstance.post).toHaveBeenCalledWith(
    '/voting-center/notification-preferences',
    expect.objectContaining({
      event: 'epoch-report',
      channel: 'telegram',
      enabled: false,
    }),
  );
});

test('failed deliveries on a connected Telegram ask for a relink', async () => {
  serve(telegram({ failed: 3 }));
  mount();
  const callout = await screen.findByTestId('telegram-relink');
  expect(callout).toHaveTextContent('Telegram did not deliver 3 alerts');
  expect(screen.getByText('Needs relinking')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Relink Telegram' })).toBeVisible();
  expect(
    screen.getByRole('button', { name: 'Retry failed Telegram deliveries' }),
  ).toBeVisible();
});

test('a delegated stakeholder session reads its settings as the delegator the API answers for', async () => {
  const stakeholder: GovernanceSession = {
    role: 'stakeholder',
    credential: 'stake-a',
    delegatedTo: 'drep1delegated',
    expiresAt: '2027-01-01T00:00:00Z',
  };
  const delegator = { role: 'delegator', credential: 'stake-a' };
  get.mockImplementation(async (path) => {
    if (path === '/auth/governance/session') return { data: stakeholder };
    if (path === '/voting-center/telegram')
      return { data: { ...telegram(), ...delegator } };
    if (path === '/voting-center/notification-preferences')
      return { data: { ...delegator, events: [] } };
    return {
      data: { ...delegator, enabled: true, items: [{ drep: 'drep1abc' }] },
    };
  });
  mount();
  expect(await screen.findByText('drep1abc')).toBeVisible();
  expect(await screen.findByText('Connected')).toBeVisible();
  expect(screen.queryByText(/could not load/i)).toBeNull();
});

test('an Always Abstain stakeholder session reads its settings as a delegator', async () => {
  const delegator = { role: 'delegator', credential: 'stake-a' };
  get.mockImplementation(async (path) => {
    if (path === '/auth/governance/session')
      return {
        data: {
          role: 'stakeholder',
          credential: 'stake-a',
          expiresAt: '2027-01-01T00:00:00Z',
        },
      };
    if (path === '/voting-center/telegram')
      return { data: { ...telegram(), ...delegator } };
    if (path === '/voting-center/notification-preferences')
      return { data: { ...delegator, events: [] } };
    return {
      data: { ...delegator, enabled: true, items: [{ drep: 'drep1abc' }] },
    };
  });
  mount();
  expect(await screen.findByText('drep1abc')).toBeVisible();
  expect(
    screen.queryByRole('heading', { name: 'Confirm your wallet' }),
  ).toBeNull();
  expect(settingsReads().length).toBeGreaterThan(0);
});

test('without a governance session the page asks for a wallet signature here', async () => {
  get.mockImplementation(async (path) => {
    if (path === '/auth/governance/session') throw responseError(401);
    return { data: {} };
  });
  mount();
  const confirm = await screen.findByRole('button', {
    name: 'Confirm with wallet',
  });
  expect(screen.queryByRole('link', { name: /voting center/i })).toBeNull();
  fireEvent.click(confirm);
  expect(getRoleMenuState().signingIn).toBe('stakeholder');
  expect(get.mock.calls.map(([path]) => path)).toEqual([
    '/auth/governance/session',
  ]);
});

test('waits for the session recheck before starting settings reads with a cached session', async () => {
  const client = new QueryClient();
  client.setQueryData(governanceSessionKey, session);
  const recheck = Promise.withResolvers<{ data: GovernanceSession }>();
  get.mockImplementation(async (path) =>
    path === '/auth/governance/session'
      ? recheck.promise
      : successfulResponse(path),
  );
  mount(client);
  expect(screen.getByText('Checking your governance session…')).toBeVisible();
  expect(settingsReads()).toEqual([]);
  await act(async () => recheck.resolve({ data: session }));
  expect(
    await screen.findByRole('checkbox', {
      name: 'A new governance action opens: On-site',
    }),
  ).toBeChecked();
  expect(await screen.findByText('drep1abc')).toBeVisible();
});

test.each(['notification-preferences', 'subscriptions', 'telegram', 'discord'])(
  'offers a way to verify again when %s rejects a current session',
  async (resource) => {
    get.mockImplementation(async (path) => {
      if (path === `/voting-center/${resource}`) throw responseError(403);
      return successfulResponse(path);
    });
    mount();
    const verify = await screen.findByRole('button', {
      name: 'Confirm your wallet',
    });
    fireEvent.click(verify);
    expect(getRoleMenuState().signingIn).toBe('drep');
  },
);

test('a temporary preferences failure leaves an exit and can be retried without re-verifying', async () => {
  let attempts = 0;
  get.mockImplementation(async (path) => {
    if (path === '/voting-center/notification-preferences' && ++attempts === 1)
      throw responseError(503);
    return successfulResponse(path);
  });
  mount();
  expect(
    await screen.findByText('We could not load your preferences.'),
  ).toBeVisible();
  expect(
    screen.queryByRole('button', { name: 'Confirm your wallet' }),
  ).not.toBeInTheDocument();
  const grid = within(screen.getByRole('region', { name: 'What goes where' }));
  fireEvent.click(grid.getByRole('button', { name: 'Try again' }));
  expect(await grid.findByRole('checkbox', { name: /on-site/i })).toBeChecked();
  expect(attempts).toBe(2);
});

const stakeAccount: GovernanceSession = {
  role: 'stakeholder',
  credential: 'stake-a',
  expiresAt: '2027-01-01T00:00:00Z',
  linkedAccount: true,
};
const linkedDrep: GovernanceSession = {
  role: 'drep',
  credential: 'drep-linked',
  expiresAt: '2027-01-01T00:00:00Z',
};
type Config = { params?: { role?: string } } | undefined;
function serveRoles(roles: GovernanceSession[], active = stakeAccount) {
  get.mockImplementation(async (path, config?: Config) => {
    if (path === '/auth/governance/session') return { data: active };
    if (path === '/auth/governance/roles') return { data: roles };
    const role = config?.params?.role;
    const owner =
      role === 'drep'
        ? { role: 'drep', credential: linkedDrep.credential }
        : { role: 'delegator', credential: stakeAccount.credential };
    if (path === '/voting-center/telegram' || path === '/voting-center/discord')
      return { data: { ...telegram(), ...owner } };
    if (path === '/voting-center/notification-preferences')
      return { data: { ...owner, events: [] } };
    return {
      data: { ...owner, enabled: true, items: [{ drep: `${role}-follow` }] },
    };
  });
}

test('a stake-account sign-in with a claimed DRep reads settings as the DRep, with no delegation', async () => {
  serveRoles([linkedDrep, stakeAccount]);
  mount();
  expect(await screen.findByText('drep-follow')).toBeVisible();
  expect(screen.queryByText(/could not load/i)).toBeNull();
  expect(settingsReads().length).toBeGreaterThan(0);
  for (const [, config] of settingsReads())
    expect(config).toMatchObject({ params: { role: 'drep' } });
});

test('with DRep and delegator roles verified, a picker switches which role the settings are for', async () => {
  serveRoles([linkedDrep, { ...stakeAccount, delegatedTo: 'drep1someone' }], {
    ...stakeAccount,
    delegatedTo: 'drep1someone',
  });
  mount();
  expect(await screen.findByText('drep-follow')).toBeVisible();
  const picker = screen.getByRole('radiogroup', {
    name: 'Notification settings for',
  });
  fireEvent.click(
    within(picker).getByRole('radio', { name: 'Cardanizen / Stakeholder' }),
  );
  expect(await screen.findByText('delegator-follow')).toBeVisible();
  expect(
    within(picker).getByRole('radio', { name: 'Cardanizen / Stakeholder' }),
  ).toBeChecked();
});

test('a role picked in another tab is followed here', async () => {
  serveRoles([linkedDrep, { ...stakeAccount, delegatedTo: 'drep1someone' }], {
    ...stakeAccount,
    delegatedTo: 'drep1someone',
  });
  mount();
  expect(await screen.findByText('drep-follow')).toBeVisible();
  const stop = settings.start();
  const otherTab = new BroadcastChannel('1694.settings');
  otherTab.postMessage({ key: 'notificationRole', value: 'delegator' });
  expect(await screen.findByText('delegator-follow')).toBeVisible();
  otherTab.close();
  stop();
});

test('a single verified role shows no picker', async () => {
  serveRoles([linkedDrep], linkedDrep);
  mount();
  expect(await screen.findByText('drep-follow')).toBeVisible();
  expect(
    screen.queryByRole('radiogroup', { name: 'Notification settings for' }),
  ).toBeNull();
});
