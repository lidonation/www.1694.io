import 'fake-indexeddb/auto';
import { act, render, screen, waitFor } from '@testing-library/react';
import { AxiosError, type AxiosResponse } from 'axios';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { AuthenticationService } from '@/auth/authService';
import { AuthProvider, useAuth } from '@/context/authContext';
import {
  isSignOutPending,
  savedAccount,
  setSignOutPending,
  wipeNumber,
} from '@/lib/offline/store';
import { onWipe, rememberAccount, wipeSavedData } from '@/lib/offline/wipe';
import { AuthMethod, type AuthResult } from '../../../types/auth';

const api = vi.hoisted(() => ({
  getAuthSession: vi.fn(),
  logoutSession: vi.fn(),
  userLogin: vi.fn(),
}));
vi.mock('@/services/requests/authSession', () => api);
vi.mock('@/services/requests/userLogin', () => api);

const session = {
  stakeKey: 'stake1owner',
  loginMethod: AuthMethod.CARDANO_SIGNER,
  expiresAt: '2099-01-01',
};
const account = (stakeKeyBech32: string) =>
  ({
    success: true,
    accountInfo: {
      stakeKeyBech32,
      dRepInfo: {},
      loginCredentials: { signature: 's', key: 'k' },
    },
  }) as AuthResult;
const unreachable = () => Promise.reject(new AxiosError('Network Error'));

function setup(stake = session.stakeKey) {
  const service = new AuthenticationService();
  service.registerProvider(AuthMethod.CARDANO_SIGNER, {
    connect: async () => account(stake),
    reconnect: async () => account(stake),
    disconnect: async () => {},
    getAccountInfo: async () => account(stake).accountInfo,
    isConnected: () => false,
  } as never);
  let auth!: ReturnType<typeof useAuth>;
  function Probe() {
    auth = useAuth();
    return <p>{auth.isAuthenticated ? 'Signed in' : 'Signed out'}</p>;
  }
  const page = render(
    <AuthProvider service={service}>
      <Probe />
    </AuthProvider>,
  );
  return { service, page, auth: () => auth };
}
vi.mock('@/auth/signerDrep', () => ({ findSignerDrep: async () => null }));

beforeEach(async () => {
  api.getAuthSession.mockReset().mockResolvedValue(session);
  api.logoutSession.mockReset().mockResolvedValue(undefined);
  api.userLogin.mockReset().mockResolvedValue({ session });
  await wipeSavedData();
  await setSignOutPending(false);
});
afterEach(() => vi.restoreAllMocks());

test('signing out wipes at once, and does not wait for the server', async () => {
  const { auth } = setup();
  await screen.findByText('Signed in');
  await waitFor(async () =>
    expect(await savedAccount()).toMatch(/:stake1owner$/),
  );
  const before = await wipeNumber();
  api.logoutSession.mockImplementation(() => new Promise(() => {}));
  act(() => void auth().logout());
  await waitFor(async () => expect(await wipeNumber()).toBe(before + 1));
  expect(await savedAccount()).toBeUndefined();
});

test('an expired session keeps saved data; another account wipes it', async () => {
  await rememberAccount('stake1owner', 0);
  const before = await wipeNumber();
  await rememberAccount('stake1owner', 0);
  expect(await wipeNumber()).toBe(before);
  await rememberAccount('stake1owner', 1);
  expect(await wipeNumber()).toBe(before + 1);
  await rememberAccount('stake1other', 1);
  expect(await wipeNumber()).toBe(before + 2);
  expect(await savedAccount()).toBe('1:stake1other');
});

test('a sign-out made offline is not undone, and is sent before anything else', async () => {
  const first = setup();
  await screen.findByText('Signed in');
  api.logoutSession.mockImplementation(unreachable);
  await act(() =>
    first
      .auth()
      .logout()
      .catch(() => {}),
  );
  expect(await isSignOutPending()).toBe(true);
  first.page.unmount();

  // A reload while the server still cannot be reached.
  api.getAuthSession.mockClear();
  const { service } = setup();
  await waitFor(() => expect(api.logoutSession).toHaveBeenCalledTimes(2));
  expect(screen.getByText('Signed out')).toBeVisible();
  expect(api.getAuthSession).not.toHaveBeenCalled();

  api.logoutSession.mockResolvedValue(undefined);
  act(() => void window.dispatchEvent(new Event('online')));
  await waitFor(async () => expect(await isSignOutPending()).toBe(false));
  expect(await service.finishSignOut()).toBe(true);
  expect(api.logoutSession).toHaveBeenCalledTimes(3);
});

test('a session the server no longer knows counts as signed out', async () => {
  await setSignOutPending(true);
  api.logoutSession.mockRejectedValue(
    new AxiosError('', '', undefined, undefined, {
      status: 401,
    } as AxiosResponse),
  );
  expect(await new AuthenticationService().finishSignOut()).toBe(true);
  expect(await isSignOutPending()).toBe(false);
});

test('an old sign-out never ends a new sign-in', async () => {
  api.getAuthSession.mockResolvedValue(null);
  const { auth, service } = setup();
  await screen.findByText('Signed out');
  await setSignOutPending(true);
  await act(async () => {
    await auth().authenticate(AuthMethod.CARDANO_SIGNER, {
      challenge: { challengeId: 'c' },
    });
  });
  expect(screen.getByText('Signed in')).toBeVisible();
  await service.finishSignOut();
  expect(api.logoutSession).not.toHaveBeenCalled();
});

test('another tab that signs out ends the sign-in here, without a request', async () => {
  setup();
  await screen.findByText('Signed in');
  await waitFor(async () => expect(await savedAccount()).toBeDefined());
  const elsewhere = new BroadcastChannel('1694.saved-data');
  act(() => elsewhere.postMessage(1_000_000));
  await screen.findByText('Signed out');
  expect(api.logoutSession).not.toHaveBeenCalled();
  elsewhere.close();
});

test('a tab opened in the background notices a wipe it slept through', async () => {
  vi.resetModules();
  const { onWipe } = await import('@/lib/offline/wipe');
  const { wipeStored } = await import('@/lib/offline/store');
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
  const heard = vi.fn();
  const stop = onWipe(heard);
  await new Promise((resolve) => setTimeout(resolve, 50));
  // The message of the other tab never arrives.
  await wipeStored();
  hidden.mockReturnValue(false);
  document.dispatchEvent(new Event('visibilitychange'));
  await waitFor(() => expect(heard).toHaveBeenCalledWith(true));
  stop();
});

test('a tab does not end its own new session when it wipes for another account', async () => {
  const heard = vi.fn();
  const stop = onWipe(heard);
  await wipeSavedData();
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(heard.mock.calls).toEqual([[false]]);
  stop();
});
