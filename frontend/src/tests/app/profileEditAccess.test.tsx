import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import { renderUi } from '../components/ui/helpers';
import { ProfileEditAccess } from '@/components/ownership/ProfileEditAccess';
const s = vi.hoisted(() => ({
  state: 'owner-claimed',
  authenticated: true,
  claim: {} as Record<string, unknown>,
  signIn: vi.fn(),
  retry: vi.fn(),
  select: vi.fn(),
  profiles: [{ claimedDRepBech32: 'claimed-profile' }],
  query: '',
}));
vi.mock('next/navigation', async (original) => ({
  ...(await original<typeof import('next/navigation')>()),
  useSearchParams: () => new URLSearchParams(s.query),
}));
vi.mock('@/context/authContext', () => ({
  useAuth: () => ({
    isAuthenticated: s.authenticated,
    isAuthenticating: false,
    accountInfo: { dRepInfo: { dRepIdBech32: 'own-profile' } },
    requestSignIn: s.signIn,
  }),
}));
vi.mock('@/context/globalContext', () => ({
  useWallet: () => ({
    user: { dRepClaimInfo: s.claim },
    setUserInfo: s.select,
  }),
}));
vi.mock('@/hooks/useProfileOwnership', () => ({
  useProfileOwnership: () => ({
    state: s.state,
    isOwner: s.state.startsWith('owner-'),
    retry: s.retry,
  }),
}));
vi.mock('@/hooks/useGetVoterClaimedProfilesQuery', () => ({
  useGetVoterClaimedProfilesQuery: () => ({ claimedProfiles: s.profiles }),
}));
beforeEach(() => {
  s.state = 'owner-claimed';
  s.authenticated = true;
  s.claim = {
    dRepIDToClaimBech32: 'own-profile',
    hasLoadedClaimMetadata: true,
  };
  s.query = '';
  vi.clearAllMocks();
  s.retry.mockResolvedValue(undefined);
});
const view = () =>
  renderUi(
    <ProfileEditAccess>
      <form aria-label="Protected edit">
        <input aria-label="Name" />
      </form>
    </ProfileEditAccess>,
  );
test('a fresh check completes before the form is shown', async () => {
  let resolve!: () => void;
  s.retry.mockReturnValue(
    new Promise<void>((r) => {
      resolve = r;
    }),
  );
  view();
  expect(screen.queryByRole('form')).not.toBeInTheDocument();
  expect(s.retry).toHaveBeenCalledOnce();
  resolve();
  expect(await screen.findByRole('form')).toBeVisible();
});
test.each(['not-owner', 'unavailable'])(
  '%s has no writable form',
  async (state) => {
    s.state = state;
    view();
    await screen.findByText(
      state === 'not-owner'
        ? 'You cannot edit this profile'
        : 'Ownership check unavailable',
    );
    expect(screen.queryByRole('form')).not.toBeInTheDocument();
    if (state === 'unavailable') {
      fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
      expect(s.retry).toHaveBeenCalledTimes(2);
    }
  },
);
test('failed published details offer retry but never an empty editor', async () => {
  s.claim.metadataLoadFailed = true;
  view();
  await screen.findByText('Profile details unavailable');
  expect(screen.queryByRole('form')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(s.select).toHaveBeenCalledWith({
    dRepClaimInfo: {
      dRepIDToClaimBech32: 'own-profile',
      isCurrentlyClaiming: 'yes',
    },
  });
});
test('signed-out entry asks for the existing sign-in flow without forcing an unclosable modal', () => {
  s.authenticated = false;
  view();
  expect(screen.queryByRole('form')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
  expect(s.signIn).toHaveBeenCalledOnce();
});
test('without a selected ID offers own/claimed profiles instead of an empty form', () => {
  s.claim.dRepIDToClaimBech32 = undefined;
  view();
  expect(screen.queryByRole('form')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'claimed-profile' }));
  expect(s.select).toHaveBeenCalledWith({
    dRepClaimInfo: {
      dRepIDToClaimBech32: 'claimed-profile',
      isCurrentlyClaiming: 'yes',
    },
  });
});

test('the linked DRep replaces a stale selection before any form is shown', () => {
  s.query = 'drep=linked-profile';
  view();
  expect(s.select).toHaveBeenCalledWith({
    dRepClaimInfo: {
      dRepIDToClaimBech32: 'linked-profile',
      isCurrentlyClaiming: 'yes',
    },
  });
  expect(screen.getByRole('status')).toHaveTextContent(
    'Checking profile ownership',
  );
  expect(
    screen.queryByRole('form', { name: 'Protected edit' }),
  ).not.toBeInTheDocument();
});

test('a link to the already selected DRep keeps the current selection', async () => {
  s.query = 'drep=own-profile';
  view();
  expect(
    await screen.findByRole('form', { name: 'Protected edit' }),
  ).toBeInTheDocument();
  expect(s.select).not.toHaveBeenCalled();
});
