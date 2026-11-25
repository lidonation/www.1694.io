import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import { WalletInfoCard } from '@/components/molecules/WalletInfoCard';
import type { HeaderTrigger } from '@/components/layout/header.types';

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
const trigger: HeaderTrigger = (props) => (
  <button {...props}>Wallet fixture</button>
);
beforeEach(() => {
  vi.clearAllMocks();
});

test('the compact connected trigger retains wallet details and logout behavior', async () => {
  vi.useFakeTimers();
  try {
    render(<WalletInfoCard test_name="header" renderTrigger={trigger} />);
    const button = screen.getByRole('button', { name: 'Wallet fixture' });
    expect(button).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Logout' }));
    await act(async () => {
      vi.advanceTimersByTime(400);
    });
    expect(state.disconnect).toHaveBeenCalledTimes(1);
    expect(button).toHaveAttribute('aria-expanded', 'false');
  } finally {
    vi.useRealTimers();
  }
});
