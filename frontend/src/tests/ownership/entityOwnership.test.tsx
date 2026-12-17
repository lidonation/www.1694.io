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
function profile(claimsEnabled = true) {
  return render(
    <EntityOwnershipProvider
      claimsEnabled={claimsEnabled}
      slug="kijani-labs"
      claimed={false}
    >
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

const removal = {
  state: 'no_longer_manager',
  claimPending: false,
  removedAt: '2026-12-04T00:00:00+00:00',
  reason: 'Raised in a dispute: <b>left</b> in November.',
};
function claimedProfile(claimed = true) {
  return render(
    <EntityOwnershipProvider claimsEnabled slug="kijani-labs" claimed={claimed}>
      <EntityProfile
        slug="kijani-labs"
        result={{ status: 'found', value: fixture as Profile }}
        onRetry={() => {}}
      />
    </EntityOwnershipProvider>,
    { wrapper: Wrapper },
  );
}
const alert = (name: string) =>
  document.querySelector(`[data-entity-manager-alert="${name}"]`);
test('a signed-in account on a managed profile may ask to manage it too, never claim it', async () => {
  reply({ state: 'managed_by_another', claimPending: false });
  const { container } = claimedProfile();
  await screen.findByRole('heading', {
    name: 'You do not manage this profile',
  });
  expect(
    screen.getByText(
      'You are signed in as addr_alice. Kijani Labs is managed by accounts whose claims a person at Lido Nation approved. If you also work for Kijani Labs, you can ask to manage it too: your claim is checked the same way, and no one loses access.',
    ),
  ).toBeVisible();
  expect(
    screen.getByRole('link', { name: 'Ask to manage this profile' }),
  ).toHaveAttribute('href', expect.stringMatching(/\/kijani-labs\/claim$/));
  expect(screen.queryByRole('link', { name: 'Claim this profile' })).toBeNull();
  expect(tabs()).toHaveLength(2);
  await expectNoAxeViolations(container);
});
test('a removed manager reads the warning alert with the reason in place of the band', async () => {
  reply(removal);
  const { container } = claimedProfile();
  await waitFor(() => expect(alert('removed')).not.toBeNull());
  expect(alert('removed')).toHaveTextContent(
    'You no longer manage this profileRemoved by Lido Nation on 4 December 2026. The reason, in the reviewer’s words: “Raised in a dispute: <b>left</b> in November.” If this is wrong, raise a dispute.',
  );
  expect(container.querySelector('[data-entity-manager-alert] b')).toBeNull();
  expect(
    within(alert('removed') as HTMLElement).getByRole('link', {
      name: 'raise a dispute',
    }),
  ).toHaveAttribute(
    'href',
    expect.stringContaining('/dispute?subject=wrong_managers'),
  );
  expect(
    screen.queryByRole('heading', { name: 'You do not manage this profile' }),
  ).toBeNull();
  expect(screen.queryByRole('heading', { name: 'Is this you?' })).toBeNull();
  expect(tabs()).toHaveLength(2);
  await expectNoAxeViolations(container);
});
test('a removed last manager also gets the visitor band with Claim this profile', async () => {
  reply(removal);
  profile();
  await screen.findByRole('heading', { name: 'Is this you?' });
  expect(alert('removed')).not.toBeNull();
  expect(
    screen.getByRole('link', { name: 'Claim this profile' }),
  ).toBeVisible();
  expect(screen.queryByRole('form')).toBeNull();
  expect(tabs()).toHaveLength(2);
});
test('the visitor band offers no claim entry while public claim entry is off', async () => {
  reply(removal);
  profile(false);
  await screen.findByRole('heading', { name: 'Is this you?' });
  expect(screen.queryByRole('link', { name: 'Claim this profile' })).toBeNull();
});
test('a manager is told the date another account asked, never who, and who was approved with them', async () => {
  reply({
    ...manager,
    claimWaitingSince: '2026-12-04T09:30:00.000Z',
    secondManager: {
      name: 'Joseph Mwangi',
      role: 'CTO',
      since: '2026-12-05T00:00:00+00:00',
    },
  });
  const { container } = claimedProfile();
  await screen.findByRole('heading', { name: 'Your claim was approved' });
  expect(alert('asked')).toHaveTextContent(
    'Someone asked to manage this profile tooOn 4 December 2026 another account sent a claim on Kijani Labs. A person at Lido Nation checks it as they checked yours, and you are told who it is only if it is approved. If you think it is wrong, raise a dispute.',
  );
  expect(alert('second')).toHaveTextContent(
    'A second manager was approvedJoseph Mwangi, CTO, manages Kijani Labs with you from 5 December 2026. Each manager can do everything you can. To have a manager removed, raise a dispute: a person at Lido Nation decides.',
  );
  // The alerts come before the manager's band.
  const band = screen.getByRole('heading', { name: 'Your claim was approved' });
  for (const name of ['asked', 'second'])
    expect(
      alert(name)!.compareDocumentPosition(band) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  expect(tabs()).toHaveLength(4);
  await expectNoAxeViolations(container);
});
test('a manager with no waiting claim and no later manager sees neither alert', async () => {
  reply(manager);
  claimedProfile();
  await screen.findByRole('heading', { name: 'Your claim was approved' });
  expect(alert('asked')).toBeNull();
  expect(alert('second')).toBeNull();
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
    <EntityOwnershipProvider claimsEnabled slug="kijani-labs" claimed>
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
    <EntityOwnershipProvider claimsEnabled slug="kijani-labs" claimed>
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

test.each([
  ['a manager without the managers', { ...manager, managers: undefined }],
  [
    'a manager who is not among the managers',
    { ...manager, managers: [{ ...manager.managers[0], you: false }] },
  ],
  [
    'a manager without the waiting claim answer',
    { ...manager, claimWaitingSince: undefined },
  ],
  [
    'a removal without its reason',
    {
      state: 'no_longer_manager',
      claimPending: false,
      removedAt: '2026-12-04T00:00:00+00:00',
      reason: ' ',
    },
  ],
])('%s fails closed', async (_, body) => {
  reply(body);
  const { result } = renderHook(
    () => useEntityOwnership('kijani-labs', false),
    { wrapper: Wrapper },
  );
  await waitFor(() => expect(result.current.state).toBe('unavailable'));
  expect(result.current.isManager).toBe(false);
  expect(result.current.management).toBeUndefined();
});
test('the managers and the removal reach the page only with their own answer', async () => {
  const waiting = {
    ...manager,
    claimWaitingSince: '2026-12-04T09:00:00.000Z',
    secondManager: {
      name: 'Jo',
      role: 'CTO',
      since: '2026-12-05T00:00:00+00:00',
    },
  };
  reply(waiting);
  const { result, rerender } = renderHook(
    () => useEntityOwnership('kijani-labs', true),
    { wrapper: Wrapper },
  );
  await waitFor(() => expect(result.current.isManager).toBe(true));
  expect(result.current.management).toEqual({
    managers: manager.managers,
    claimWaitingSince: waiting.claimWaitingSince,
    secondManager: waiting.secondManager,
  });
  expect(result.current.removed).toBeUndefined();
  reply({
    state: 'no_longer_manager',
    claimPending: false,
    removedAt: '2026-12-04T00:00:00+00:00',
    reason: 'Left the company.',
  });
  generation.value = 2;
  rerender();
  await waitFor(() => expect(result.current.state).toBe('hidden'));
  expect(result.current.isManager).toBe(false);
  expect(result.current.management).toBeUndefined();
  expect(result.current.removed).toEqual({
    at: '2026-12-04T00:00:00+00:00',
    reason: 'Left the company.',
  });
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
    <EntityOwnershipProvider claimsEnabled slug="kijani-labs" claimed={false}>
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
    <EntityOwnershipProvider claimsEnabled slug="kijani-labs" claimed>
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
