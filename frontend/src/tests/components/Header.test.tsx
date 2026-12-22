import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { renderToString } from 'react-dom/server';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { createAgent } from '@ui-sdk/react/agent';
import { expectNoAxeViolations } from './ui/helpers';
import { AccountMenuProvider } from '@/context/accountMenuContext';
import { Header } from '@/components/atoms/Header';
import messages from '../../../messages/en.json';

// Review permissions are outside the header navigation fixtures.
vi.mock('@/components/review/ReviewMenuEntry', async (original) => ({
  ...(await original<object>()),
  useReviewMenu: () => null,
}));

vi.mock('@/hooks/useMyDonations', () => ({
  useMyDonations: () => ({ query: {} }),
}));

const state = vi.hoisted(() => ({
  path: '/en',
  isSaved: true,
  connected: false,
  connecting: false,
  replace: vi.fn(),
  openModal: vi.fn(),
}));
vi.mock('next/navigation', async (original) => ({
  ...(await original<object>()),
  usePathname: () => state.path,
  useParams: () => ({ locale: 'en' }),
  useRouter: () => ({
    replace: state.replace,
    push: vi.fn(),
    prefetch: vi.fn(),
  }),
}));
vi.mock('@/context/globalContext', () => ({
  useWallet: () => ({
    wallet: { isConnected: state.connected, isConnecting: state.connecting },
    user: { dRepProfilesClaimed: [] },
  }),
  useModals: () => ({ openModal: state.openModal }),
  ModalType: { LOGIN: 'LOGIN' },
}));
vi.mock('@/hooks/useTheme', () => ({
  useTheme: () => ({
    isSaved: state.isSaved,
  }),
}));
vi.mock('@/hooks/useGetOwnership', () => ({
  useGetOwnership: () => ({
    ownership: null,
    isOwnershipLoading: false,
    isError: false,
  }),
}));
vi.mock('@/hooks/useGetVoterClaimedProfilesQuery', () => ({
  useGetVoterClaimedProfilesQuery: () => ({
    claimedProfiles: [],
    isClaimedProfilesLoading: false,
    fetchError: null,
  }),
}));
vi.mock('@/hooks/useProfileOwnership', () => ({
  useProfileOwnership: () => ({
    state: 'visitor',
    isOwner: false,
    retry: vi.fn(),
  }),
}));
vi.mock('@/components/molecules/NotificationDrawer', () => ({
  default: () => <button>Notifications</button>,
}));
vi.mock('@/components/organisms/SliderMenu', () => ({
  SliderMenu: () => <div>Mobile menu</div>,
}));

const agent = createAgent();
let client: QueryClient;

function view(locale = 'en', localeMessages: typeof messages = messages) {
  return render(
    <NextIntlClientProvider locale={locale} messages={localeMessages}>
      <QueryClientProvider client={client}>
        <AccountMenuProvider>
          <Header />
        </AccountMenuProvider>
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
}
async function key(name: string) {
  act(() => {
    fireEvent.keyDown(document.activeElement!, { key: name });
  });
  await act(() => new Promise((resolve) => setTimeout(resolve, 30)));
}
async function open(name: string) {
  const trigger = screen.getByRole('button', { name });
  act(() => trigger.focus());
  fireEvent.click(trigger);
  await act(() => new Promise((resolve) => setTimeout(resolve, 30)));
  return trigger;
}
beforeEach(() => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  window.matchMedia = vi.fn().mockReturnValue({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  });
  vi.clearAllMocks();
  state.isSaved = true;
  state.path = '/en';
  state.connected = false;
  state.connecting = false;
  window.history.replaceState(null, '', '/en');
  localStorage.clear();
});
describe('shared header', () => {
  test('names the beta badge from the locale messages', () => {
    view('ja', { ...messages, shell: { ...messages.shell, beta: 'ベータ' } });
    const logo = screen.getByRole('img', { name: '1694.io' }).closest('a');
    expect(logo).toHaveAccessibleName('1694.io ベータ');
    expect(within(logo!).getByText('ベータ')).toBeVisible();
  });
  test('links the wordmark and first navigation icon to localized home', () => {
    view();
    const nav = screen.getByRole('navigation');
    const first = within(nav).getAllByRole('link')[0];
    expect(first).toHaveAccessibleName('Home');
    expect(first).toHaveAttribute('href', '/en');
    expect(first).toHaveAttribute('aria-current', 'page');
    const logo = screen.getByRole('img', { name: '1694.io' }).closest('a');
    expect(logo).toHaveAttribute('href', '/en');
    expect(logo).toHaveAccessibleName('1694.io Beta');
    expect(within(logo!).getByText('Beta')).toBeVisible();
    expect(within(nav).getByRole('link', { name: 'DReps' })).toHaveAttribute(
      'href',
      '/en/dreps/list',
    );
    expect(
      within(nav).getByRole('link', { name: 'Analytics' }),
    ).toHaveAttribute('href', '/en/analytics');
    expect(within(nav).getByRole('link', { name: 'Pulse' })).toHaveAttribute(
      'href',
      '/en/cardano-governance-pulse',
    );
  });
  test.each([
    '/cardano-governance-proposals',
    '/cardano-governance-proposals/42',
    '/cardano-governance-actions',
    '/cardano-governance-actions/id',
    '/cardano-governance-surveys',
    '/cardano-governance-surveys/abc/0',
  ])('marks Proposals current on %s', (path) => {
    state.path = `/en${path}`;
    view();
    expect(screen.getByRole('button', { name: 'Proposals' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(screen.getByRole('link', { name: 'Home' })).not.toHaveAttribute(
      'aria-current',
    );
  });
  test('does not match prefix collisions', () => {
    state.path = '/en/cardano-governance-actions-extra';
    view();
    expect(
      screen.getByRole('button', { name: 'Proposals' }),
    ).not.toHaveAttribute('aria-current');
  });
  test.each([
    [
      'Proposals',
      [
        ['Off chain', '/cardano-governance-proposals'],
        ['On chain', '/cardano-governance-actions'],
        ['Surveys & Polls', '/cardano-governance-surveys'],
      ],
    ],
    [
      'Learn',
      [
        ['About DReps', '/dreps'],
        ['CIP-1694', '/learn/cip-1694'],
        ['Constitution', '/learn/cardano-governance-constitution'],
      ],
    ],
  ] as const)(
    '%s opens localized links and Escape restores its trigger',
    async (name, items) => {
      view();
      const trigger = await open(name);
      expect(trigger).toHaveAttribute('aria-expanded', 'true');
      for (const [label, href] of items)
        expect(screen.getByRole('link', { name: label })).toHaveAttribute(
          'href',
          `/en${href}`,
        );
      const menu = screen
        .getByRole('link', { name: items[0][0] })
        .closest('ul')!;
      expect(
        [...menu.querySelectorAll('a')].map((a) => a.getAttribute('href')),
      ).toEqual(items.map(([, href]) => `/en${href}`));
      for (const a of screen.getAllByRole('link'))
        expect(a.getAttribute('href')).not.toMatch(
          /^\/en\/(proposals|dreps\/notes|cardano-mbos-groups|cardano-treasury-funded-entities)(\/|$)/,
        );
      await key('Escape');
      expect(trigger).toHaveAttribute('aria-expanded', 'false');
      expect(trigger).toHaveFocus();
    },
  );
  test('offers native language names and preserves path, query, hash and other preferences', async () => {
    state.path = '/en/dreps/list';
    window.history.replaceState(null, '', '/en/dreps/list?page=2#votes');
    localStorage.setItem(
      '1694.preferences',
      JSON.stringify({ v: 1, theme: 'dark', other: 7 }),
    );
    view();
    await open('Language: English');
    for (const label of [
      'English',
      'Deutsch',
      '日本語',
      'Kiswahili',
      '简体中文',
      'Tiếng Việt',
    ])
      expect(
        screen.getByRole('menuitemradio', { name: label }),
      ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'Deutsch' }));
    expect(state.replace.mock.calls[0][0]).toBe('/de/dreps/list?page=2#votes');
    expect(JSON.parse(localStorage.getItem('1694.preferences')!)).toEqual({
      v: 1,
      theme: 'dark',
      language: 'de',
    });
  });
  test('still switches language when storage is unavailable', async () => {
    const spy = vi
      .spyOn(Storage.prototype, 'setItem')
      .mockImplementation(() => {
        throw new Error('denied');
      });
    view();
    await open('Language: English');
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'Deutsch' }));
    expect(state.replace).toHaveBeenCalled();
    spy.mockRestore();
  });
  test('marks the header hydrated only on the client, for browser checks', () => {
    const html = renderToString(
      <NextIntlClientProvider locale="en" messages={messages}>
        <QueryClientProvider client={client}>
          <AccountMenuProvider>
            <Header />
          </AccountMenuProvider>
        </QueryClientProvider>
      </NextIntlClientProvider>,
    );
    expect(html).toContain('data-header-hydrated="false"');
    view();
    expect(
      document.querySelector('header[data-header-hydrated="true"]'),
    ).not.toBeNull();
  });
  test('puts global search first in the actions and restores focus on Escape', async () => {
    state.path = '/en/dreps/list';
    view();
    const trigger = screen.getByRole('button', { name: 'Search 1694.io' });
    expect(trigger.closest('.header-actions')?.firstElementChild).toBe(trigger);
    expect(screen.queryByRole('button', { name: /^Theme:/ })).toBeNull();
    await open('Search 1694.io');
    expect(
      screen.getByRole('combobox', { name: 'Search 1694.io' }),
    ).toHaveFocus();
    await key('Escape');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });
  test('retains notification and wallet triggers and mounts the mobile menu', async () => {
    view();
    expect(
      await screen.findByRole('button', { name: 'Notifications' }),
    ).toBeInTheDocument();
    fireEvent.click(await screen.findByRole('button', { name: 'Wallet' }));
    expect(state.openModal).not.toHaveBeenCalled();
    fireEvent.click(
      await screen.findByRole('menuitem', {
        name: /^Sign into one or more roles/,
      }),
    );
    fireEvent.click(await screen.findByRole('menuitem', { name: /^DRep/ }));
    expect(state.openModal).toHaveBeenCalledWith('LOGIN', {
      roleFirst: 'drep',
    });
    expect(screen.getByText('Mobile menu')).toBeInTheDocument();
  });
});

test('the named control bridge opens language choices and global search', async () => {
  view();
  let result;
  await act(async () => {
    result = await agent.act({
      steps: [
        {
          ref: agent
            .snapshot()
            .find(
              (entry) =>
                entry.component === 'menu' &&
                entry.label === 'Language: English',
            )!.ref,
          action: 'open',
        },
      ],
    });
  });
  expect(result, JSON.stringify(result)).toMatchObject({ ok: true });
  expect(
    screen.getByRole('menuitemradio', { name: 'Deutsch' }),
  ).toBeInTheDocument();
  await key('Escape');
  await act(async () => {
    result = await agent.act({
      steps: [
        {
          ref: agent
            .snapshot()
            .find(
              (entry) =>
                entry.component === 'dialog' &&
                entry.label === 'Search 1694.io',
            )!.ref,
          action: 'open',
        },
      ],
    });
  });
  expect(result, JSON.stringify(result)).toMatchObject({ ok: true });
  expect(
    screen.getByRole('combobox', { name: 'Search 1694.io' }),
  ).toBeInTheDocument();
});
test('the header and open navigation panel have no automated accessibility violations', async () => {
  const { container } = view();
  await expectNoAxeViolations(container);
  await open('Learn');
  await expectNoAxeViolations(container);
});

test.each(['{bad json', '{"v":2,"theme":"dark"}', '[]'])(
  'replaces invalid preference data when choosing language: %s',
  async (stored) => {
    localStorage.setItem('1694.preferences', stored);
    view();
    await open('Language: English');
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'Deutsch' }));
    expect(JSON.parse(localStorage.getItem('1694.preferences')!)).toEqual({
      v: 1,
      language: 'de',
    });
  },
);

test('connecting disables the wallet action and exposes its progress name', () => {
  state.connecting = true;
  view();
  expect(
    screen.getByRole('button', { name: 'Connecting wallet' }),
  ).toHaveAttribute('aria-disabled', 'true');
  fireEvent.click(screen.getByRole('button', { name: 'Connecting wallet' }));
  expect(state.openModal).not.toHaveBeenCalled();
});

test.each(['/dreps/list', '/dreps/example', '/dreps/notes'])(
  'does not mark the About DReps overview current on %s',
  async (path) => {
    state.path = `/en${path}`;
    view();
    await open('Learn');
    expect(
      screen.getByRole('link', { name: 'About DReps' }),
    ).not.toHaveAttribute('aria-current');
    expect(screen.getByRole('link', { name: 'DReps' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  },
);

test('marks only the Learn overview link current on the DReps overview', async () => {
  state.path = '/en/dreps';
  view();
  await open('Learn');
  expect(screen.getByRole('link', { name: 'About DReps' })).toHaveAttribute(
    'aria-current',
    'page',
  );
  expect(screen.getByRole('link', { name: 'DReps' })).not.toHaveAttribute(
    'aria-current',
  );
});

test('a failed shared preference save names preferences, not just the theme', () => {
  state.isSaved = false;
  view();
  expect(screen.getByRole('status')).toHaveTextContent(
    'We could not save your preferences.',
  );
  expect(screen.getByRole('status')).not.toHaveTextContent(
    'Theme could not be saved.',
  );
  expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
});
