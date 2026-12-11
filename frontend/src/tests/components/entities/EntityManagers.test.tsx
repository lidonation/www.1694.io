import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { EntityProfileClient } from '@/components/entities/EntityProfileClient';
import { UnsavedChangesProvider } from '@/components/providers/UnsavedChangesProvider';
import { entityProfileFromBody, type EntityProfile } from '@/lib/entityProfile';
import fixture from '../../../../cypress/fixtures/entity-profile.json';
import en from '../../../../messages/en.json';
import { expectNoAxeViolations } from '../ui/helpers';

vi.mock('@/context/authContext', () => ({
  useAuth: () => ({
    isAuthenticated: true,
    isAuthenticating: false,
    accountInfo: { stakeKeyBech32: 'alice', addressBech32: 'addr_alice' },
    sessionChange: null,
  }),
}));
vi.mock('@/auth/sessionState', () => ({
  sessionGeneration: () => 1,
  endSession: vi.fn(),
}));
vi.mock('@/lib/entityClaimFeature', () => ({ entityClaimsEnabled: true }));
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
  usePathname: () => '/en/cardano-treasury-funded-entities/kijani-labs/edit',
}));
const router = {
  bfcacheId: 't',
  push: vi.fn(),
  replace: vi.fn(),
  back: vi.fn(),
  forward: vi.fn(),
  refresh: vi.fn(),
  prefetch: vi.fn(),
};
const claim = {
  id: '550e8400-e29b-41d4-a716-446655440000',
  state: 'approved',
  email: 'amina@kijanilabs.example',
  submittedAt: '2026-11-10T00:00:00+00:00',
  reviewStartedAt: '2026-11-11T00:00:00+00:00',
  decidedAt: '2026-11-14T00:00:00+00:00',
  reason: null,
};
const amina = {
  name: 'Amina Otieno',
  role: 'Operations lead',
  since: claim.decidedAt,
  you: true,
};
const joseph = {
  name: 'Joseph Mwangi',
  role: 'CTO',
  since: '2026-12-05T08:00:00+00:00',
  you: false,
};
const manager = (managers: object[]) => ({
  state: 'manager',
  claimPending: false,
  claim,
  managers,
  claimWaitingSince: null,
  secondManager: null,
});
const wallet = (n: number) => ({
  stakeAddress: `stake1u${'q'.repeat(50)}${n}`,
  action: { id: `gov_action1${'a'.repeat(50)}${n}`, title: `Action ${n}` },
  method: 'signed_message',
  provedAt: '2026-11-20',
  sharedWithActions: 0,
});
const body = (status: string) => ({
  ...fixture,
  identity: {
    ...fixture.identity,
    status: {
      ...fixture.identity.status,
      value: status,
      recordedOn: status === 'unclaimed' ? '2026-12-05' : '2026-11-14',
    },
  },
  linkedWallets: [wallet(1), wallet(2)],
});
const seed = () => {
  const result = entityProfileFromBody(body('claimed_wallet_linked'));
  if (result.status !== 'found') throw Error('fixture');
  return result.value as EntityProfile;
};
type Api = { me: unknown; profile: unknown; leave: () => Response };
const api: Api = { me: null, profile: null, leave: () => new Response('{}') };
let fetcher: ReturnType<typeof vi.fn>;
beforeEach(() => {
  vi.useFakeTimers({
    shouldAdvanceTime: true,
    now: new Date('2026-12-05T12:00:00Z'),
  });
  api.profile = body('claimed_wallet_linked');
  fetcher = vi.fn(async (url: string, init?: RequestInit) => {
    const path = String(url);
    if (path.endsWith('/managers/me/leave') && init?.method === 'POST')
      return api.leave();
    if (path.endsWith('/me')) return new Response(JSON.stringify(api.me));
    if (path.endsWith('/details'))
      return new Response(JSON.stringify({ published: [], changes: [] }));
    if (path.endsWith('/entities/kijani-labs'))
      return new Response(JSON.stringify(api.profile));
    return new Response('{}', { status: 404 });
  });
  vi.stubGlobal('fetch', fetcher);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  router.replace.mockReset();
});
let client: QueryClient;
const view = () => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <AppRouterContext.Provider value={router}>
      <QueryClientProvider client={client}>
        <NextIntlClientProvider
          locale="en"
          messages={en}
          timeZone="UTC"
          now={new Date('2026-12-05T12:00:00Z')}
        >
          <UnsavedChangesProvider>
            <EntityProfileClient
              slug="kijani-labs"
              tab="edit"
              seed={{ status: 'found', value: seed() }}
            />
          </UnsavedChangesProvider>
        </NextIntlClientProvider>
      </QueryClientProvider>
    </AppRouterContext.Provider>,
  );
};
const section = () =>
  screen.findByRole('region', { name: 'Who manages this profile' });
const tabs = () =>
  within(
    screen.getByRole('navigation', { name: 'Entity sections' }),
  ).getAllByRole('link');
const leaves = () =>
  fetcher.mock.calls.filter(([url]) =>
    String(url).endsWith('/managers/me/leave'),
  );

test('each manager with role and since, "(you)" on one’s own, Stop managing and the dispute link', async () => {
  api.me = manager([amina, joseph]);
  const { container } = view();
  const managers = await section();
  const rows = within(managers)
    .getAllByRole('listitem')
    .map((row) => row.textContent);
  expect(rows).toEqual([
    'Amina Otieno (you)Operations lead · since 14 November 2026',
    'Joseph MwangiCTO · since 5 December 2026',
  ]);
  expect(managers).toHaveTextContent(
    'Each manager is an account with its own approved claim, and can do everything on these tabs. A visitor never sees who manages the profile.',
  );
  expect(managers).not.toHaveTextContent('You are the only manager');
  expect(managers).toHaveTextContent(
    'To have another manager removed, raise a dispute. A person at Lido Nation decides; you cannot remove another manager yourself.',
  );
  expect(
    within(managers).getByRole('link', { name: 'Raise a dispute' }),
  ).toHaveAttribute(
    'href',
    expect.stringContaining('/dispute?subject=wrong_managers'),
  );
  expect(
    within(managers).queryByRole('button', { name: /remove/i }),
  ).toBeNull();
  // After the form.
  const form = screen.getByRole('form', { name: 'Edit details' });
  expect(
    form.compareDocumentPosition(managers) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  await expectNoAxeViolations(container);
});

test('with a second manager: the dialog says who still manages it and what this writes; Stop managing removes the owner tabs without a reload', async () => {
  api.me = manager([amina, joseph]);
  view();
  fireEvent.click(
    within(await section()).getByRole('button', {
      name: 'Stop managing this profile',
    }),
  );
  const dialog = await screen.findByRole('dialog', {
    name: 'Stop managing Kijani Labs?',
  });
  expect(dialog).toHaveTextContent(
    'You lose Edit details and Linked wallets at once. Joseph Mwangi still manages Kijani Labs. Your links stay until a manager withdraws them.',
  );
  const writes = dialog.querySelector('[data-entity-stop-writes]')!;
  expect(writes).toHaveTextContent(
    'What this writesIn the public Record5 December 2026 · A manager stopped managing the profile · By The entityThe other manager is toldJoseph Mwangi is told: “A manager of Kijani Labs stopped managing it on 5 December 2026.”',
  );
  expect(dialog).not.toHaveTextContent('will have no manager');
  await expectNoAxeViolations(dialog);
  // A Record page read before the stop must not hide the line it writes.
  client.setQueryData(['entity-record', 'kijani-labs', 1], { entries: [] });
  api.leave = () => {
    api.me = { state: 'managed_by_another', claimPending: false };
    return new Response(
      JSON.stringify({ claimId: claim.id, lastManager: false, managers: 1 }),
    );
  };
  await act(async () => {
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Stop managing' }),
    );
  });
  await screen.findByRole('heading', {
    name: 'You do not manage this profile',
  });
  expect(leaves()).toHaveLength(1);
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.queryByRole('form', { name: 'Edit details' })).toBeNull();
  expect(
    screen.queryByRole('region', { name: 'Who manages this profile' }),
  ).toBeNull();
  expect(tabs()).toHaveLength(2);
  expect(screen.getByText('Claimed · wallet linked')).toBeVisible();
  expect(
    screen.getByRole('link', { name: 'Ask to manage this profile' }),
  ).toBeVisible();
  expect(router.replace).toHaveBeenCalledWith(
    '/en/cardano-treasury-funded-entities/kijani-labs',
    undefined,
  );
  expect(client.getQueryData(['entity-record', 'kijani-labs', 1])).toBe(
    undefined,
  );
});

test('the last manager is warned first; after it the profile reads Not claimed, keeps its links and offers Claim this profile', async () => {
  api.me = manager([amina]);
  view();
  const managers = await section();
  expect(managers).toHaveTextContent(
    'You are the only manager. If you stop, the profile is not claimed.',
  );
  fireEvent.click(
    within(managers).getByRole('button', {
      name: 'Stop managing this profile',
    }),
  );
  const dialog = await screen.findByRole('dialog', {
    name: 'Stop managing Kijani Labs?',
  });
  expect(
    dialog.querySelector('[data-entity-stop-managing="last"]'),
  ).toHaveTextContent(
    'Kijani Labs will have no managerYou are its only manager. The profile becomes Not claimed. Its 2 wallet links stay in force until revoked, and anyone, you too, can claim it again.',
  );
  expect(dialog.querySelector('[data-entity-stop-writes]')).toHaveTextContent(
    'What this writesIn the public Record5 December 2026 · The last manager stopped managing the profile: it is not claimed · By The entityYou are toldYou stopped managing Kijani Labs on 5 December 2026. The profile is not claimed now; you can claim it again.',
  );
  expect(dialog).not.toHaveTextContent('You lose Edit details');
  await expectNoAxeViolations(dialog);
  api.leave = () => {
    api.me = { state: 'no_claim', claimPending: false };
    api.profile = body('unclaimed');
    return new Response(
      JSON.stringify({ claimId: claim.id, lastManager: true, managers: 0 }),
    );
  };
  await act(async () => {
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Stop managing' }),
    );
  });
  await screen.findByRole('heading', { name: 'Is this you?' });
  expect(tabs()).toHaveLength(2);
  expect(screen.queryByRole('form', { name: 'Edit details' })).toBeNull();
  expect(
    screen.getByRole('link', { name: 'Claim this profile' }),
  ).toBeVisible();
  expect(
    await screen.findByText(
      'Not claimed since 5 December 2026: no account manages it. 2 wallets linked.',
    ),
  ).toBeVisible();
  expect(screen.getByText('Not claimed')).toBeVisible();
  expect(screen.queryByText(/Claimed ·/)).toBeNull();
  const links = screen.getByRole('region', { name: /Linked wallets/ });
  expect(within(links).getAllByRole('listitem')).toHaveLength(2);
});

test('a failed stop changes nothing and keeps the dialog; Keep managing closes it', async () => {
  api.me = manager([amina, joseph]);
  api.leave = () => new Response('{}', { status: 503 });
  view();
  const trigger = within(await section()).getByRole('button', {
    name: 'Stop managing this profile',
  });
  fireEvent.click(trigger);
  const dialog = await screen.findByRole('dialog');
  await act(async () => {
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Stop managing' }),
    );
  });
  expect(
    await within(dialog).findByText('Could not stop managing'),
  ).toBeVisible();
  expect(dialog).toHaveTextContent(
    'Nothing changed: you still manage Kijani Labs. Try again.',
  );
  expect(screen.getByRole('form', { name: 'Edit details' })).toBeVisible();
  expect(tabs()).toHaveLength(4);
  fireEvent.click(
    within(dialog).getByRole('button', { name: 'Keep managing' }),
  );
  await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(router.replace).not.toHaveBeenCalled();
});

test('a manager already removed elsewhere gets the server’s answer, not a stale failure', async () => {
  api.me = manager([amina, joseph]);
  api.leave = () => {
    api.me = {
      state: 'no_longer_manager',
      claimPending: false,
      removedAt: '2026-12-05T10:00:00+00:00',
      reason: 'Left in November.',
    };
    return new Response('{}', { status: 404 });
  };
  view();
  fireEvent.click(
    within(await section()).getByRole('button', {
      name: 'Stop managing this profile',
    }),
  );
  const dialog = await screen.findByRole('dialog');
  await act(async () => {
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Stop managing' }),
    );
  });
  await vi.waitFor(() =>
    expect(
      document.querySelector('[data-entity-manager-alert="removed"]'),
    ).not.toBeNull(),
  );
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.queryByText('Could not stop managing')).toBeNull();
  expect(tabs()).toHaveLength(2);
});
