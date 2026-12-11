import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import {
  onlineManager,
  QueryClient,
  QueryClientProvider,
} from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, expect, test, vi } from 'vitest';
import { EntityProfileClient } from '@/components/entities/EntityProfileClient';
import type { EntityProfile } from '@/lib/entityProfile';
import en from '../../../../messages/en.json';
import fixture from '../../../../cypress/fixtures/entity-profile.json';
import rows from '../../../../cypress/fixtures/entity-wallet-links.json';

const auth = vi.hoisted(() => ({
  isAuthenticated: true,
  isAuthenticating: false,
  accountInfo: { stakeKeyBech32: 'alice', addressBech32: 'addr_alice' },
  sessionChange: null,
}));
const generation = vi.hoisted(() => ({ value: 1 }));
vi.mock('@/context/authContext', () => ({ useAuth: () => auth }));
vi.mock('@/auth/sessionState', () => ({
  sessionGeneration: () => generation.value,
  endSession: vi.fn(),
}));
vi.mock('next/navigation', async (original) => ({
  ...(await original<typeof import('next/navigation')>()),
  usePathname: () => '/en/cardano-treasury-funded-entities/kijani-labs/wallets',
  useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }),
}));
const manager = {
  state: 'manager',
  claimPending: false,
  claim: {
    id: '550e8400-e29b-41d4-a716-446655440000',
    state: 'approved',
    email: 'private@example.test',
    submittedAt: '2026-12-01T00:00:00Z',
    reviewStartedAt: '2026-12-02T00:00:00Z',
    decidedAt: '2026-12-03T00:00:00Z',
    reason: null,
  },
  managers: [
    { name: 'Ama', role: 'Director', since: '2026-12-03T00:00:00Z', you: true },
  ],
  claimWaitingSince: null,
  secondManager: null,
};
const profile = fixture as EntityProfile;
const response = (body: unknown) => new Response(JSON.stringify(body));
afterEach(() => {
  vi.unstubAllGlobals();
  auth.isAuthenticated = true;
  auth.isAuthenticating = false;
  auth.accountInfo = { stakeKeyBech32: 'alice', addressBech32: 'addr_alice' };
  generation.value = 1;
});
function view() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const ui = () => (
    <QueryClientProvider client={client}>
      <NextIntlClientProvider
        locale="en"
        messages={en}
        timeZone="UTC"
        now={new Date('2026-12-05')}
      >
        <EntityProfileClient
          slug={profile.slug}
          seed={{ status: 'found', value: profile }}
          tab="wallets"
        />
      </NextIntlClientProvider>
    </QueryClientProvider>
  );
  const result = render(ui());
  return { ...result, client, refresh: () => result.rerender(ui()) };
}
test('wallets route renders one profile head and manager-only tab only after the server approves', async () => {
  let finish: (r: Response) => void = () => {};
  const fetcher = vi.fn(async (url) =>
    String(url).endsWith('/me')
      ? new Promise<Response>((resolve) => {
          finish = resolve;
        })
      : response([rows[0]]),
  );
  vi.stubGlobal('fetch', fetcher);
  const result = view();
  expect(screen.queryByRole('button', { name: 'Link a wallet' })).toBeNull();
  expect(
    fetcher.mock.calls.some(([url]) => String(url).includes('/wallet-links')),
  ).toBe(false);
  finish(response(manager));
  await screen.findByRole('button', { name: 'Withdraw link' });
  expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
  expect(
    screen.getByText(
      'A link gives no permission and attributes nothing. It does not show who wrote or submitted an action.',
    ),
  ).toBeVisible();
  auth.isAuthenticated = false;
  generation.value++;
  result.refresh();
  await waitFor(() =>
    expect(screen.queryByRole('button', { name: 'Withdraw link' })).toBeNull(),
  );
  expect(screen.queryByText(rows[0].action.title)).toBeNull();
  await waitFor(() =>
    expect(
      result.client.getQueriesData({ queryKey: ['entity-wallet-links'] }),
    ).toHaveLength(0),
  );
});
test('non-manager and unavailable access never read or reveal private links', async () => {
  const fetcher = vi.fn(async (_url: unknown) =>
    response({ state: 'managed_by_another', claimPending: false }),
  );
  vi.stubGlobal('fetch', fetcher);
  const result = view();
  await screen.findByRole('heading', {
    name: 'You do not manage this profile',
  });
  expect(screen.queryByRole('button', { name: 'Link a wallet' })).toBeNull();
  expect(fetcher.mock.calls.every(([url]) => String(url).endsWith('/me'))).toBe(
    true,
  );
  result.unmount();
});

test('switching managers cancels the old private read and rejects its late response', async () => {
  let finish: (r: Response) => void = () => {};
  let oldSignal: AbortSignal | undefined;
  let lists = 0;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url, init) => {
      if (String(url).endsWith('/me')) return response(manager);
      if (++lists === 1) {
        oldSignal = init.signal;
        return new Promise<Response>((resolve) => {
          finish = resolve;
        });
      }
      return response([
        {
          ...rows[6],
          action: { ...rows[6].action, title: 'Second manager data' },
        },
      ]);
    }),
  );
  const result = view();
  await waitFor(() => expect(oldSignal).toBeDefined());
  auth.accountInfo = { stakeKeyBech32: 'bob', addressBech32: 'addr_bob' };
  generation.value++;
  result.refresh();
  await screen.findByText('Second manager data');
  expect(oldSignal?.aborted).toBe(true);
  finish(response([rows[0]]));
  await waitFor(() =>
    expect(screen.queryByRole('button', { name: 'Withdraw link' })).toBeNull(),
  );
  expect(screen.queryByText(rows[0].action.title)).toBeNull();
});

test('reconnecting preserves a manager withdrawal reason', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url) => {
      if (String(url).endsWith('/me')) {
        await new Promise((resolve) => setTimeout(resolve, 30));
        return response(manager);
      }
      return response([rows[0]]);
    }),
  );
  view();
  fireEvent.click(await screen.findByRole('button', { name: 'Withdraw link' }));
  fireEvent.input(screen.getByRole('textbox', { name: 'Reason' }), {
    target: { value: 'Our public reason' },
  });
  await act(async () => {
    onlineManager.setOnline(false);
  });
  await act(async () => {
    onlineManager.setOnline(true);
  });
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 100));
  });
  expect(screen.getByRole('textbox', { name: 'Reason' })).toHaveValue(
    'Our public reason',
  );
});
