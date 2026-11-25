import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import { WalletInfoCard } from '@/components/molecules/WalletInfoCard';

const state = vi.hoisted(() => ({ disconnect: vi.fn() }));
vi.mock('@/context/globalContext', () => ({
  useWallet: () => ({
    wallet: { isConnected: true, stakeKeyBech32: 'stake_test_fixture' },
    user: { signatureData: { currentSignatureId: 12 } },
    disconnectWallet: state.disconnect,
  }),
}));
vi.mock('@/components/atoms/ConnectedWalletCard', () => ({
  ConnectedWalletCard: () => <div>Connected wallet</div>,
}));
vi.mock('@/components/molecules/DelegatedTo', () => ({
  DelegatedTo: () => <div>Delegation details</div>,
}));
beforeEach(() => {
  vi.clearAllMocks();
});

test('the legacy mobile wallet card retains wallet details and logout behavior', async () => {
  vi.useFakeTimers();
  try {
    render(<WalletInfoCard test_name="mobile-menu" />);
    fireEvent.click(screen.getByText('Connected wallet'));
    expect(screen.getByAltText('Toggle to close wallet details')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Logout' }));
    await act(async () => {
      vi.advanceTimersByTime(400);
    });
    expect(state.disconnect).toHaveBeenCalledTimes(1);
    expect(
      screen.getByAltText('Toggle to open wallet details'),
    ).toBeInTheDocument();
  } finally {
    vi.useRealTimers();
  }
});
