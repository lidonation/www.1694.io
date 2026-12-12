import { fireEvent, render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { EntityClaimClient } from '@/components/entities/EntityClaimClient';
import { UnsavedChangesProvider } from '@/components/providers/UnsavedChangesProvider';
import type { EntityProfile } from '@/lib/entityProfile';
import { setDraftOwner } from '@/lib/accountDrafts';
import fixture from '../../../../cypress/fixtures/entity-profile.json';
import en from '../../../../messages/en.json';
import { expectNoAxeViolations } from '../ui/helpers';

vi.mock('@/context/authContext', () => ({
  useAuth: () => ({
    isAuthenticated: true,
    isAuthenticating: false,
    accountInfo: { stakeKeyBech32: 'alice', addressBech32: 'addr_alice' },
    sessionChange: null,
    requestSignIn: vi.fn(),
  }),
}));
vi.mock('@/auth/sessionState', () => ({
  sessionGeneration: () => 0,
  endSession: vi.fn(),
}));
const api = vi.hoisted(() => ({
  issueClaimCode: vi.fn(),
  submitClaim: vi.fn(),
  readClaim: vi.fn(),
}));
vi.mock('@/services/requests/entityClaims', async (original) => ({
  ...(await original<typeof import('@/services/requests/entityClaims')>()),
  ...api,
}));
vi.mock('next/navigation', async (original) => ({
  ...(await original<typeof import('next/navigation')>()),
  usePathname: () => '/en/cardano-treasury-funded-entities/kijani-labs/claim',
}));
const router = {
  push: vi.fn(),
  replace: vi.fn(),
  back: vi.fn(),
  forward: vi.fn(),
  refresh: vi.fn(),
  prefetch: vi.fn(),
};
const own = {
  id: '550e8400-e29b-41d4-a716-446655440000',
  entityId: 'kijani',
  code: '1694-claim-ABCD-EFGH',
  name: 'Ada',
  role: 'Director',
  email: 'ada@kijanilabs.example',
  publishedCodeUrl: 'https://kijanilabs.example/proof',
  note: '',
  authorised: true,
  state: 'submitted',
  submittedAt: '2026-12-04T00:00:00+00:00',
  emailConfirmedAt: null,
  reviewStartedAt: null,
  decidedAt: null,
  reason: null,
};
const unclaimed = fixture as unknown as EntityProfile;
const claimed = {
  ...unclaimed,
  identity: {
    ...unclaimed.identity,
    status: { ...unclaimed.identity.status, value: 'claimed' },
  },
} as EntityProfile;
function me(body: unknown) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(JSON.stringify(body))),
  );
}
const view = (profile: EntityProfile) =>
  render(
    <AppRouterContext.Provider value={{ ...router, bfcacheId: 't' }}>
      <QueryClientProvider
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
          <UnsavedChangesProvider>
            <EntityClaimClient
              slug="kijani-labs"
              seed={{ status: 'found', value: profile }}
            />
          </UnsavedChangesProvider>
        </NextIntlClientProvider>
      </QueryClientProvider>
    </AppRouterContext.Provider>,
  );
const managedAlert = () =>
  document.querySelector('[data-entity-claim-managed]');
beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
  setDraftOwner('alice', 0);
  api.issueClaimCode.mockResolvedValue({
    code: '1694-claim-ABCD-EFGH',
    expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
  });
  api.submitClaim.mockReset();
  api.readClaim.mockReset();
});
afterEach(() => vi.unstubAllGlobals());

test('a managed profile: Ask to manage it too, with the warning alert and the same form', async () => {
  me({ state: 'managed_by_another', claimPending: false });
  const { container } = view(claimed);
  expect(
    screen.getByRole('heading', {
      level: 1,
      name: 'Ask to manage Kijani Labs too',
    }),
  ).toBeVisible();
  const crumbs = screen.getByRole('navigation', { name: 'Breadcrumb' });
  expect(within(crumbs).getByText('Ask to manage')).toBeVisible();
  expect(within(crumbs).queryByText('Claim this profile')).toBeNull();
  await screen.findByText('1694-claim-ABCD-EFGH');
  expect(managedAlert()).toHaveTextContent(
    'Kijani Labs already has a managerApproving your claim adds you as a second manager and removes no one. A person at Lido Nation checks it the same way. The manager is told that someone asked, not who; if your claim is approved, they are told your name and role.',
  );
  // The alert comes before the form's first field.
  expect(
    managedAlert()!.compareDocumentPosition(
      screen.getByLabelText('Your name'),
    ) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  await expectNoAxeViolations(container);
});

test('Ask to manage sends the same claim request, then shows the claimant its claim', async () => {
  me({ state: 'managed_by_another', claimPending: false });
  api.submitClaim.mockResolvedValue(own);
  view(claimed);
  await screen.findByText('1694-claim-ABCD-EFGH');
  for (const [label, value] of [
    ['Your name', 'Ada'],
    ['Your role', 'Director'],
    ['Organisation email address', 'ada@kijanilabs.example'],
    ['Link to the published code', 'https://kijanilabs.example/proof'],
  ])
    fireEvent.input(screen.getByLabelText(label), { target: { value } });
  fireEvent.click(screen.getByRole('checkbox'));
  fireEvent.click(screen.getByRole('button', { name: 'Review claim' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Send claim' }));
  await screen.findByRole('heading', { name: 'Your claim was sent' });
  expect(api.submitClaim).toHaveBeenCalledWith(
    'kijani-labs',
    expect.objectContaining({ name: 'Ada', role: 'Director' }),
    'en',
  );
});

test.each([
  ['submitted', 'Your claim was sent'],
  ['in_review', 'Your claim is being checked'],
  ['declined', 'Your claim was declined'],
])(
  'a claim on a managed profile reads as %s, and a declined one may start again',
  async (state, heading) => {
    const claim = {
      ...own,
      state,
      emailConfirmedAt: '2026-12-04T01:00:00+00:00',
      reviewStartedAt: state === 'submitted' ? null : '2026-12-04T02:00:00Z',
      decidedAt: state === 'declined' ? '2026-12-05T00:00:00+00:00' : null,
      reason: state === 'declined' ? 'Not checked.' : null,
    };
    me({ state: 'claim', claimPending: false, claim });
    api.readClaim.mockResolvedValue(claim);
    view(claimed);
    await screen.findByRole('heading', { name: heading });
    expect(managedAlert()).toBeNull();
    const again = screen.queryByRole('button', { name: 'Start a new claim' });
    if (state !== 'declined') expect(again).toBeNull();
    else {
      fireEvent.click(again!);
      await screen.findByText('1694-claim-ABCD-EFGH');
      expect(managedAlert()).not.toBeNull();
    }
  },
);

test('a manager reading the page sees their approved claim, not the form', async () => {
  const claim = {
    ...own,
    state: 'approved',
    emailConfirmedAt: '2026-12-04T01:00:00+00:00',
    reviewStartedAt: '2026-12-04T02:00:00+00:00',
    decidedAt: '2026-12-05T00:00:00+00:00',
  };
  me({
    state: 'manager',
    claimPending: false,
    claim,
    managers: [
      { name: 'Ada', role: 'Director', since: claim.decidedAt, you: true },
    ],
    claimWaitingSince: null,
    secondManager: null,
  });
  api.readClaim.mockResolvedValue(claim);
  view(claimed);
  await screen.findByRole('heading', { name: 'Your claim was approved' });
  expect(screen.queryByLabelText('Your name')).toBeNull();
});

test('an unclaimed profile keeps Claim this profile with no alert', async () => {
  me({ state: 'no_claim', claimPending: false });
  view(unclaimed);
  expect(
    screen.getByRole('heading', { level: 1, name: 'Claim this profile' }),
  ).toBeVisible();
  await screen.findByText('1694-claim-ABCD-EFGH');
  expect(managedAlert()).toBeNull();
});
