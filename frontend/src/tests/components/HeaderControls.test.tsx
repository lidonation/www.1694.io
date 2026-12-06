import { act, fireEvent, screen } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import { WalletInfoCard } from '@/components/molecules/WalletInfoCard';
import { renderUi } from './ui/helpers';

// Rendered without a query client, like the donations row above: no Review item.
vi.mock('@/components/review/ReviewMenuEntry', async (original) => ({
  ...(await original<object>()),
  useReviewMenu: () => null,
}));

vi.mock('@/hooks/useMyDonations', () => ({
  useMyDonations: () => ({ query: {} }),
}));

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
  vi.clearAllMocks();
  state.connected = true;
  state.file = false;
  state.disconnect.mockResolvedValue(undefined);
});

test.each([false, true])(
  'legacy wallet adapter uses shared menu and the session-specific signout label (file: %s)',
  async (file) => {
    state.file = file;
    renderUi(<WalletInfoCard test_name="legacy" />);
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
  renderUi(<WalletInfoCard test_name="legacy" />);
  expect(
    screen.queryByTestId('legacy-wallet-info-card'),
  ).not.toBeInTheDocument();
});
