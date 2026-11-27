import { act, render, screen } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { AuthProvider, useAuth } from '@/context/authContext';
import type { AuthenticationService } from '@/auth/authService';
import { AuthMethod, type AuthResult } from '../../../types/auth';

vi.mock('@/auth/authService', () => ({ authService: {} }));
vi.mock('@/services/requests/postAutoClaimProfile', () => ({
  postAutoClaimProfile: vi.fn(),
}));

test('a late cancelled request cannot sign out a newer authenticated account', async () => {
  let auth!: ReturnType<typeof useAuth>;
  function Probe() {
    auth = useAuth();
    return (
      <p>
        {auth.isAuthenticated ? auth.accountInfo?.stakeKeyBech32 : 'Signed out'}
      </p>
    );
  }
  let oldComplete!: (value: AuthResult) => void;
  const authenticate = vi
    .fn()
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          oldComplete = resolve;
        }),
    )
    .mockResolvedValueOnce({
      success: true,
      accountInfo: { stakeKeyBech32: 'stake1new' },
    });
  const service = {
    authenticate,
    isConnected: () => false,
    reconnect: async () => ({ success: false }),
    getActiveProviderName: () => AuthMethod.HOT_WALLET,
  } as unknown as AuthenticationService;
  render(
    <AuthProvider service={service}>
      <Probe />
    </AuthProvider>,
  );
  let old!: Promise<AuthResult>;
  act(() => {
    old = auth.authenticate(AuthMethod.HOT_WALLET, 'old');
  });
  await act(async () => {
    await auth.authenticate(AuthMethod.HOT_WALLET, 'new');
  });
  expect(screen.getByText('stake1new')).toBeVisible();
  await act(async () => {
    oldComplete({ success: false, outcome: { kind: 'cancelled' } });
    await old;
  });
  expect(screen.getByText('stake1new')).toBeVisible();
  expect(auth.isAuthenticating).toBe(false);
});

test('wallet invalidation clears visible account state and cancels a pending authentication result', async () => {
  let auth!: ReturnType<typeof useAuth>;
  let notify!: (
    change: import('@/auth/walletSession').WalletSessionChange,
  ) => void;
  let finish!: (value: AuthResult) => void;
  const service = {
    isConnected: () => false,
    reconnect: async () => ({ success: false }),
    getActiveProviderName: () => AuthMethod.HOT_WALLET,
    onWalletSessionChange: (listener: typeof notify) => {
      notify = listener;
      return () => {};
    },
    authenticate: () =>
      new Promise<AuthResult>((resolve) => {
        finish = resolve;
      }),
  } as unknown as AuthenticationService;
  function Probe() {
    auth = useAuth();
    return <p>{auth.sessionChange?.stakeAddress ?? 'No change'}</p>;
  }
  render(
    <AuthProvider service={service}>
      <Probe />
    </AuthProvider>,
  );
  let pending!: Promise<AuthResult>;
  act(() => {
    pending = auth.authenticate(AuthMethod.HOT_WALLET, 'eternl');
  });
  act(() => {
    notify({ reason: 'account_changed', stakeAddress: 'stake1old' });
  });
  expect(auth.isAuthenticated).toBe(false);
  expect(auth.accountInfo).toBeNull();
  expect(screen.getByText('stake1old')).toBeVisible();
  await act(async () => {
    finish({
      success: true,
      accountInfo: {
        address: '',
        addressBech32: '',
        stakeKeyBech32: 'stake1late',
      },
    });
    await pending;
  });
  expect(auth.isAuthenticated).toBe(false);
  expect(auth.walletApi).toBeUndefined();
});
