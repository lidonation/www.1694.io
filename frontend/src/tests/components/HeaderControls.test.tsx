import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import { WalletInfoCard } from '@/components/molecules/WalletInfoCard';
import NotificationDrawer from '@/components/molecules/NotificationDrawer';
import type { HeaderTrigger } from '@/components/layout/header.types';

const state = vi.hoisted(() => ({ disconnect: vi.fn() }));
vi.mock('@/context/globalContext', () => ({
  useWallet: () => ({
    wallet: { isConnected: true, stakeKeyBech32: 'stake_test_fixture' },
    user: { signatureData: { currentSignatureId: 12 } },
    disconnectWallet: state.disconnect,
  }),
}));
vi.mock('@/hooks/useGetUserNotificationQuery', () => ({
  useGetUserNotificationQuery: () => ({
    notifications: [
      { id: 1, isRead: false, isArchived: false },
      { id: 2, isRead: true, isArchived: false },
      { id: 3, isRead: false, isArchived: true },
    ],
    refetch: vi.fn(),
  }),
}));
vi.mock('@/services/requests/postNotificationRequests', () => ({
  postMarkNotificationAsRead: vi.fn(),
  postMarkNotificationAsUnread: vi.fn(),
}));
vi.mock('@/components/atoms/SingleNotification', () => ({
  default: () => <li>Notification fixture</li>,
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

test('the notification trigger retains the unread count and existing popup contents', () => {
  render(
    <NotificationDrawer
      renderTrigger={(props) => (
        <button {...props}>Notifications fixture</button>
      )}
    />,
  );
  expect(screen.getByText('1')).toBeInTheDocument();
  const button = screen.getByRole('button', { name: 'Notifications fixture' });
  fireEvent.click(button);
  expect(button).toHaveAttribute('aria-expanded', 'true');
  expect(screen.getAllByText('Notification fixture').length).toBeGreaterThan(0);
  fireEvent.keyDown(screen.getAllByRole('menu')[0], { key: 'Escape' });
  expect(button).toHaveAttribute('aria-expanded', 'false');
});
