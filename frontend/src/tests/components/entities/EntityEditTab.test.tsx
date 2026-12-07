import { act, fireEvent, render, screen } from '@testing-library/react';
import {
  onlineManager,
  QueryClient,
  QueryClientProvider,
} from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import { afterEach, expect, test, vi } from 'vitest';
import { EntityProfileClient } from '@/components/entities/EntityProfileClient';
import { UnsavedChangesProvider } from '@/components/providers/UnsavedChangesProvider';
import type { EntityProfile } from '@/lib/entityProfile';
import fixture from '../../../../cypress/fixtures/entity-profile.json';
import en from '../../../../messages/en.json';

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
  email: 'private@example.test',
  submittedAt: '2026-12-01T00:00:00+00:00',
  reviewStartedAt: '2026-12-02T00:00:00+00:00',
  decidedAt: '2026-12-03T00:00:00+00:00',
  reason: null,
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
function serve(me: unknown) {
  const fetch = vi.fn(async (url: string) => {
    const body = String(url).endsWith('/me')
      ? me
      : { published: [], changes: [] };
    return new Response(JSON.stringify(body), {
      headers: { 'Content-Type': 'application/json' },
    });
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
}
const view = () =>
  render(
    <AppRouterContext.Provider value={router}>
      <QueryClientProvider
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        <NextIntlClientProvider
          locale="en"
          messages={en}
          timeZone="UTC"
          now={new Date('2026-12-05')}
        >
          <UnsavedChangesProvider>
            <EntityProfileClient
              slug="kijani-labs"
              tab="edit"
              seed={{
                status: 'found',
                value: fixture as unknown as EntityProfile,
              }}
            />
          </UnsavedChangesProvider>
        </NextIntlClientProvider>
      </QueryClientProvider>
    </AppRouterContext.Provider>,
  );
afterEach(() => vi.unstubAllGlobals());

test('the manager, decided by the server, gets the Edit details form', async () => {
  const fetch = serve(manager);
  view();
  expect(
    await screen.findByRole('region', { name: 'Checked before it shows' }),
  ).toBeInTheDocument();
  expect(fetch.mock.calls.map(([url]) => String(url))).toEqual(
    expect.arrayContaining([
      expect.stringMatching(/\/entities\/kijani-labs\/details$/),
    ]),
  );
});

test('another signed-in account keeps the public profile and never reads the details', async () => {
  const fetch = serve({ state: 'managed_by_another', claimPending: false });
  view();
  expect(
    await screen.findByRole('heading', {
      name: 'You do not manage this profile',
    }),
  ).toBeInTheDocument();
  expect(screen.queryByRole('form')).toBeNull();
  expect(
    fetch.mock.calls.some(([url]) => String(url).endsWith('/details')),
  ).toBe(false);
});

test('network reconnect keeps the manager form and unsaved edits mounted', async () => {
  const fetch = serve(manager);
  view();
  const description = await screen.findByLabelText('Description');
  fireEvent.input(description, { target: { value: 'Keep my draft.' } });
  const calls = fetch.mock.calls.length;
  await act(async () => {
    onlineManager.setOnline(false);
    onlineManager.setOnline(true);
    await new Promise((resolve) => setTimeout(resolve, 100));
  });
  expect(screen.getByLabelText('Description')).toHaveValue('Keep my draft.');
  expect(fetch).toHaveBeenCalledTimes(calls);
});
