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
