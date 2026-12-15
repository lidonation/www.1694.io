import { act, render, screen } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { AuthProvider, useAuth } from '@/context/authContext';
import type { AuthenticationService } from '@/auth/authService';
import { AuthMethod, type AuthResult } from '../../../types/auth';

vi.mock('@/auth/authService', () => ({ authService: {} }));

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

test('server expiry clears the visible identity and disconnects once, without repeating the notice after dismissal', async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-11-28T00:00:00Z'));
  let auth!: ReturnType<typeof useAuth>;
  const disconnect = vi.fn(async () => {});
  const service = {
    isConnected: () => false,
    reconnect: async () => ({ success: false }),
    getActiveProviderName: () => AuthMethod.HOT_WALLET,
    disconnect,
    authenticate: async () => ({
      success: true,
      accountInfo: { stakeKeyBech32: 'stakeA' },
      session: {
        stakeKey: 'stakeA',
        loginMethod: AuthMethod.HOT_WALLET,
        expiresAt: '2026-11-28T00:00:01Z',
      },
    }),
  } as unknown as AuthenticationService;
  function Probe() {
    auth = useAuth();
    return null;
  }
  const view = render(
    <AuthProvider service={service}>
      <Probe />
    </AuthProvider>,
  );
  try {
    await act(async () => {
      await auth.authenticate(AuthMethod.HOT_WALLET);
    });
    expect(auth.isAuthenticated).toBe(true);
    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
    expect(auth.sessionEnded).toBe(true);
    expect(auth.accountInfo).toBeNull();
    expect(disconnect).toHaveBeenCalledOnce();
    act(() => auth.dismissSessionEnded());
    await act(async () => {
      vi.advanceTimersByTime(60000);
      window.dispatchEvent(new Event('focus'));
    });
    expect(auth.sessionEnded).toBe(false);
    expect(disconnect).toHaveBeenCalledOnce();
  } finally {
    view.unmount();
    vi.useRealTimers();
  }
});

test('pending intent is consumed once after successful sign-in, survives declined attempts, and is dropped on cancellation or navigation', async () => {
  let auth!: ReturnType<typeof useAuth>;
  const authenticate = vi
    .fn()
    .mockResolvedValueOnce({ success: false, outcome: { kind: 'declined' } })
    .mockResolvedValue({
      success: true,
      accountInfo: { stakeKeyBech32: 'stakeA' },
    });
  const service = {
    isConnected: () => false,
    reconnect: async () => ({ success: false }),
    getActiveProviderName: () => AuthMethod.HOT_WALLET,
    authenticate,
  } as unknown as AuthenticationService;
  function Probe() {
    auth = useAuth();
    return null;
  }
  render(
    <AuthProvider service={service}>
      <Probe />
    </AuthProvider>,
  );
  act(() =>
    auth.requestSignIn({
      kind: 'delegate',
      drepId: 'drepTarget',
      isRetired: true,
    }),
  );
  expect(auth.takeIntent('delegate')).toBeNull();
  await act(async () => {
    await auth.authenticate(AuthMethod.HOT_WALLET);
  });
  expect(auth.pendingIntent).toEqual({
    kind: 'delegate',
    drepId: 'drepTarget',
    isRetired: true,
  });
  await act(async () => {
    await auth.authenticate(AuthMethod.HOT_WALLET);
  });
  let intent;
  act(() => {
    intent = auth.takeIntent('delegate');
  });
  expect(intent).toEqual({
    kind: 'delegate',
    drepId: 'drepTarget',
    isRetired: true,
  });
  expect(auth.takeIntent('delegate')).toBeNull();
  act(() => {
    auth.requestSignIn({ kind: 'claim', drepId: 'drepTarget' });
  });
  expect(auth.signInRequested).toBe(false);
  expect(auth.pendingIntent).toEqual({ kind: 'claim', drepId: 'drepTarget' });
  act(() => auth.cancelSignIn());
  expect(auth.pendingIntent).toBeNull();
  act(() => auth.requestSignIn({ kind: 'write-note' }));
  window.history.pushState({}, '', '/elsewhere');
  act(() => {
    intent = auth.takeIntent('write-note');
  });
  expect(intent).toBeNull();
  window.history.replaceState({}, '', '/');
});
