import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, screen } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import { WalletInfoCard } from '@/components/molecules/WalletInfoCard';
import { renderUi } from './ui/helpers';

// Review permissions are outside the legacy wallet adapter fixture.
vi.mock('@/components/review/ReviewMenuEntry', async (original) => ({
  ...(await original<object>()),
  useReviewMenu: () => null,
}));

vi.mock('@/hooks/useMyDonations', () => ({
  useMyDonations: () => ({ query: {} }),
}));

vi.mock('next/navigation', async (original) => ({
  ...(await original<object>()),
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => '/en',
  useParams: () => ({ locale: 'en' }),
}));
vi.mock('@/auth/governanceSession', () => ({
  getVerifiedRoles: async () => [],
  switchGovernanceRole: vi.fn(),
}));
let client: QueryClient;

const state = vi.hoisted(() => ({
  connected: true,
  file: false,
  disconnect: vi.fn(),
}));
vi.mock('@/context/globalContext', () => ({
  useWallet: () => ({
    wallet: {
      isConnected: state.connected,
      stakeKeyBech32: 'stake_test_fixture',
    },
    activeWallet: state.file ? 'cardano_signer' : 'hot_wallet',
    disconnectWallet: state.disconnect,
  }),
  useModals: () => ({ openModal: vi.fn() }),
}));
vi.mock('@/hooks/useGetVoterClaimedProfilesQuery', () => ({
  useGetVoterClaimedProfilesQuery: () => ({
    claimedProfiles: [],
    isClaimedProfilesLoading: false,
    fetchError: null,
  }),
}));
vi.mock('@/hooks/useProfileOwnership', () => ({
  useProfileOwnership: () => ({ state: 'not-owner' }),
}));
beforeEach(() => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  vi.clearAllMocks();
  state.connected = true;
  state.file = false;
  state.disconnect.mockResolvedValue(undefined);
});

test.each([false, true])(
  'legacy wallet adapter uses shared menu and the session-specific signout label (file: %s)',
  async (file) => {
    state.file = file;
    renderUi(
      <QueryClientProvider client={client}>
        <WalletInfoCard test_name="legacy" />
      </QueryClientProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Wallet, connected' }));
    const menu = await screen.findByRole('menu');
    expect(menu).not.toHaveTextContent(/Disconnect|Logout/);
    await act(async () =>
      fireEvent.click(
        screen.getByRole('menuitem', {
          name: file ? 'Sign out' : 'Sign out / switch wallet',
        }),
      ),
    );
    expect(state.disconnect).toHaveBeenCalledTimes(1);
  },
);
test('legacy wallet adapter stays absent while signed out', () => {
  state.connected = false;
  renderUi(
    <QueryClientProvider client={client}>
      <WalletInfoCard test_name="legacy" />
    </QueryClientProvider>,
  );
  expect(
    screen.queryByTestId('legacy-wallet-info-card'),
  ).not.toBeInTheDocument();
});
