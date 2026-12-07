import {
  act,
  render,
  renderHook,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import {
  focusManager,
  QueryClient,
  QueryClientProvider,
} from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { useState, type ReactNode } from 'react';
import { afterEach, expect, test, vi } from 'vitest';
import { createAgent } from '@ui-sdk/react/agent';
import { useEntityOwnership } from '@/hooks/useEntityOwnership';
import {
  EntityOwnershipProvider,
  EntityOwnerAccess,
} from '@/components/entities/EntityOwnership';
import { EntityProfile } from '@/components/entities/EntityProfile';
import type { EntityProfile as Profile } from '@/lib/entityProfile';
import en from '../../../messages/en.json';
import fixture from '../../../cypress/fixtures/entity-profile.json';
import { expectNoAxeViolations } from '../components/ui/helpers';

const auth = vi.hoisted(() => ({
  isAuthenticated: true,
  isAuthenticating: false,
  accountInfo: { stakeKeyBech32: 'alice', addressBech32: 'addr_alice' },
  sessionChange: null,
  requestSignIn: vi.fn(),
}));
const generation = vi.hoisted(() => ({ value: 1 }));
vi.mock('@/context/authContext', () => ({ useAuth: () => auth }));
vi.mock('@/auth/sessionState', () => ({
  sessionGeneration: () => generation.value,
  endSession: vi.fn(),
}));
vi.mock('@/hooks/usePreferences', () => ({
  usePreferences: () => ({
    preferences: {
      adaAmounts: 'short',
      dates: 'date',
      explorer: 'cardanoscan',
      governanceActionView: '1694',
    },
  }),
}));
vi.mock('next/navigation', async (original) => ({
  ...(await original<typeof import('next/navigation')>()),
  usePathname: () => '/en/cardano-treasury-funded-entities/kijani-labs',
}));
const claim = {
  id: '550e8400-e29b-41d4-a716-446655440000',
  state: 'approved',
  email: 'private@example.test',
  submittedAt: '2026-12-01T00:00:00+00:00',
  reviewStartedAt: '2026-12-02T00:00:00+00:00',
  decidedAt: '2026-12-03T00:00:00+00:00',
  reason: 'Reason <script>unchanged</script>\nSecond line',
};
const manager = {
  state: 'manager',
  claimPending: false,
  claim,
  managers: [
    { name: 'Ama', role: 'Director', since: claim.decidedAt, you: true },
  ],
  claimWaitingSince: null,
  secondManager: null,
};
const clients: QueryClient[] = [];
function Wrapper({ children }: { children: ReactNode }) {
  const [client] = useState(() => {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    clients.push(client);
    return client;
  });
  return (
    <QueryClientProvider client={client}>
      <NextIntlClientProvider
        locale="en"
        messages={en}
        timeZone="UTC"
        now={new Date('2026-12-05')}
      >
        {children}
      </NextIntlClientProvider>
    </QueryClientProvider>
  );
}
function reply(body: unknown) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({ ok: true, json: async () => body })),
  );
}
afterEach(() => {
  clients.forEach((c) => c.clear());
  clients.length = 0;
  vi.unstubAllGlobals();
  auth.isAuthenticated = true;
  auth.isAuthenticating = false;
  auth.accountInfo = { stakeKeyBech32: 'alice', addressBech32: 'addr_alice' };
  generation.value = 1;
});
function profile() {
  return render(
    <EntityOwnershipProvider slug="kijani-labs" claimed={false}>
      <EntityOwnerAccess
        fallback={
          <EntityProfile
            slug="kijani-labs"
            result={{ status: 'found', value: fixture as Profile }}
            onRetry={() => {}}
          />
        }
      >
        <form aria-label="Owner form" />
      </EntityOwnerAccess>
    </EntityOwnershipProvider>,
    { wrapper: Wrapper },
  );
}
const tabs = () =>
  within(
    screen.getByRole('navigation', { name: 'Entity sections' }),
  ).getAllByRole('link');

test.each([
  ['not_signed_in', undefined, 'Is this you?', 2],
  ['no_claim', undefined, 'Is this you?', 2],
  ['managed_by_another', undefined, 'You do not manage this profile', 2],
  ['claim', 'submitted', 'Your claim was sent', 2],
  ['claim', 'in_review', 'Your claim is being checked', 2],
  ['claim', 'declined', 'Your claim was declined', 2],
])(
  '%s %s renders the private/public band and never mounts an owner form',
  async (state, ownState, title, count) => {
    auth.isAuthenticated = state !== 'not_signed_in';
    reply({
      state,
      claimPending: false,
      ...(ownState ? { claim: { ...claim, state: ownState } } : {}),
    });
    const { container } = profile();
    await screen.findByRole('heading', { name: title as string });
    expect(tabs()).toHaveLength(count as number);
    expect(screen.queryByRole('form')).toBeNull();
    if (ownState === 'declined') {
      expect(
        screen.getByText((_, node) => node?.textContent === claim.reason),
      ).toBeVisible();
      expect(container.querySelector('script')).toBeNull();
      expect(
        screen.getByRole('link', { name: 'Ask for another look' }),
      ).toHaveAttribute(
        'href',
        expect.stringContaining('/dispute?subject=other'),
      );
    }
    if (ownState === 'in_review')
      expect(screen.getByText(/private@example.test/)).toBeVisible();
    await expectNoAxeViolations(container);
  },
);

test('a removed manager reads the visitor band until the no-longer-a-manager board is built (#620)', async () => {
  reply({
    state: 'no_longer_manager',
    claimPending: false,
    removedAt: '2026-12-04T00:00:00+00:00',
    reason: 'Left the company.',
  });
  profile();
  await screen.findByRole('heading', { name: 'Is this you?' });
  expect(screen.queryByRole('form')).toBeNull();
  expect(tabs()).toHaveLength(2);
});
test('approved server answer alone mounts owner children', async () => {
  reply(manager);
  profile();
  expect(screen.queryByRole('form')).toBeNull();
  await screen.findByRole('form', { name: 'Owner form' });
});
test('manager gets four tabs and both actions on the profile', async () => {
  reply(manager);
  render(
    <EntityOwnershipProvider slug="kijani-labs" claimed>
      <EntityProfile
        slug="kijani-labs"
        result={{ status: 'found', value: fixture as Profile }}
        onRetry={() => {}}
      />
    </EntityOwnershipProvider>,
    { wrapper: Wrapper },
  );
  await screen.findByRole('heading', { name: 'Your claim was approved' });
  expect(tabs()).toHaveLength(4);
  expect(screen.getAllByRole('link', { name: 'Edit details' })).toHaveLength(2);
  expect(screen.getByRole('link', { name: 'Link a wallet' })).toHaveAttribute(
    'href',
    expect.stringContaining('/wallets'),
  );
});
test('failed recheck hides manager actions; retry is agent-operable and announced', async () => {
  let fail = true;
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => {
      if (fail) throw Error('offline');
      return { ok: true, json: async () => manager };
    }),
  );
  const { container } = render(
    <EntityOwnershipProvider slug="kijani-labs" claimed>
      <EntityProfile
        slug="kijani-labs"
        result={{ status: 'found', value: fixture as Profile }}
        onRetry={() => {}}
      />
    </EntityOwnershipProvider>,
    { wrapper: Wrapper },
  );
  await screen.findByRole('heading', {
    name: 'Could not check who manages this profile',
  });
  expect(tabs()).toHaveLength(2);
  fail = false;
  await act(async () => {
    await createAgent().act({ steps: [{ ref: 'Try again', action: 'press' }] });
  });
  await screen.findByRole('heading', { name: 'Your claim was approved' });
  expect(tabs()).toHaveLength(4);
  expect(
    container.querySelector('[data-entity-ownership-announcement]'),
  ).toHaveAttribute('aria-live', 'polite');
});
test('switch, sign-out and a new session never reuse manager or private claim data', async () => {
  reply(manager);
  const { result, rerender } = renderHook(
    () => useEntityOwnership('kijani-labs', false),
    { wrapper: Wrapper },
  );
  await waitFor(() => expect(result.current.isManager).toBe(true));
  let resolve!: (v: unknown) => void;
  vi.stubGlobal(
    'fetch',
    vi.fn(
      () =>
        new Promise((r) => {
          resolve = r;
        }),
    ),
  );
  auth.accountInfo = { stakeKeyBech32: 'bob', addressBech32: 'addr_bob' };
  rerender();
  expect(result.current.isManager).toBe(false);
  expect(result.current.claim).toBeUndefined();
  auth.isAuthenticated = false;
  rerender();
  expect(result.current.isManager).toBe(false);
  expect(result.current.claim).toBeUndefined();
  await act(async () => resolve({ ok: true, json: async () => manager }));
  expect(result.current.isManager).toBe(false);
  auth.accountInfo = { stakeKeyBech32: 'alice', addressBech32: 'addr_alice' };
  auth.isAuthenticated = true;
  generation.value = 2;
  reply({ state: 'no_claim', claimPending: false });
  rerender();
  expect(result.current.isManager).toBe(false);
  await waitFor(() => expect(result.current.state).toBe('visitor'));
});
test('pending visitors see only neutral copy; claimed visitors see no band or claimant data', async () => {
  auth.isAuthenticated = false;
  reply({ state: 'not_signed_in', claimPending: true });
  const { result, rerender } = renderHook(
    ({ claimed }) => useEntityOwnership('kijani-labs', claimed),
    { wrapper: Wrapper, initialProps: { claimed: false } },
  );
  await waitFor(() => expect(result.current.state).toBe('pending'));
  expect(result.current.claim).toBeUndefined();
  rerender({ claimed: true });
  expect(result.current.state).toBe('hidden');
});
test('malformed or inconsistent server answers fail closed', async () => {
  reply({
    state: 'manager',
    claimPending: false,
    claim: { ...claim, state: 'declined' },
  });
  const { result } = renderHook(
    () => useEntityOwnership('kijani-labs', false),
    { wrapper: Wrapper },
  );
  await waitFor(() => expect(result.current.state).toBe('unavailable'));
  expect(result.current.isManager).toBe(false);
});

test('a failed manager recheck removes authorization immediately and never falls back to cached approval', async () => {
  reply(manager);
  const { result } = renderHook(
    () => useEntityOwnership('kijani-labs', false),
    { wrapper: Wrapper },
  );
  await waitFor(() => expect(result.current.isManager).toBe(true));
  let reject!: (error: Error) => void;
  vi.stubGlobal(
    'fetch',
    vi.fn(
      () =>
        new Promise((_, no) => {
          reject = no;
        }),
    ),
  );
  act(() => {
    void result.current.retry();
  });
  await waitFor(() => expect(result.current.state).toBe('checking'));
  expect(result.current.isManager).toBe(false);
  expect(result.current.claim).toBeUndefined();
  await act(async () => reject(Error('offline')));
  await waitFor(() => expect(result.current.state).toBe('unavailable'));
  expect(result.current.isManager).toBe(false);
});
test('anonymous pending band is neutral and claimed visitors have no band in the DOM', async () => {
  auth.isAuthenticated = false;
  reply({ state: 'not_signed_in', claimPending: true });
  const { container, rerender } = render(
    <EntityOwnershipProvider slug="kijani-labs" claimed={false}>
      <EntityProfile
        slug="kijani-labs"
        result={{ status: 'found', value: fixture as Profile }}
        onRetry={() => {}}
      />
    </EntityOwnershipProvider>,
    { wrapper: Wrapper },
  );
  await screen.findByRole('heading', {
    name: 'A claim on this profile is being checked.',
  });
  expect(tabs()).toHaveLength(2);
  expect(screen.queryByText(/private@example/)).toBeNull();
  expect(screen.queryByRole('link', { name: 'Claim this profile' })).toBeNull();
  rerender(
    <EntityOwnershipProvider slug="kijani-labs" claimed>
      <EntityProfile
        slug="kijani-labs"
        result={{ status: 'found', value: fixture as Profile }}
        onRetry={() => {}}
      />
    </EntityOwnershipProvider>,
  );
  expect(container.querySelector('[data-ownership-state]')).toBeNull();
  expect(tabs()).toHaveLength(2);
});

test('window focus keeps a settled manager answer instead of tearing down owner children', async () => {
  reply(manager);
  profile();
  await screen.findByRole('form', { name: 'Owner form' });
  const fetcher = vi.mocked(fetch);
  const calls = fetcher.mock.calls.length;
  await act(async () => {
    focusManager.setFocused(false);
    focusManager.setFocused(true);
  });
  expect(screen.getByRole('form', { name: 'Owner form' })).toBeVisible();
  expect(fetcher).toHaveBeenCalledTimes(calls);
  focusManager.setFocused(undefined);
});
test('signed-out visitors on a claimed profile skip the private read and never flash a band', () => {
  auth.isAuthenticated = false;
  reply({ state: 'not_signed_in', claimPending: false });
  const { result } = renderHook(() => useEntityOwnership('kijani-labs', true), {
    wrapper: Wrapper,
  });
  expect(result.current.state).toBe('hidden');
  expect(fetch).not.toHaveBeenCalled();
});
