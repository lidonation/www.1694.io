import { beforeEach, expect, test, vi } from 'vitest';
import { AuthenticationService } from '@/auth/authService';
import { AuthMethod } from '../../../types/auth';
import { rewardAddressFromKeyHash } from '@/lib/cardano/address';
import type { CardanoApiWallet } from '@/models/wallet';
const storage = vi.hoisted(() => new Map());
const login = vi.hoisted(() => vi.fn());
const sessionApi = vi.hoisted(() => ({
  getAuthSession: vi.fn(),
  logoutSession: vi.fn(),
}));
vi.mock('@/services/requests/authSession', () => sessionApi);
vi.mock('@/lib', () => ({
  ACTIVE_PROVIDER_LS_KEY: 'provider',
  WALLET_LS_KEY: 'wallet',
  setItemToLocalStorage: (k, v) => storage.set(k, v),
  getItemFromLocalStorage: (k) => storage.get(k),
  removeItemFromLocalStorage: (k) => storage.delete(k),
  deleteDataFromSession: (k) => sessionStorage.removeItem(k),
  decodeToken: () => ({
    isExpired: false,
    decoded: { stakeKey: rewardAddressFromKeyHash(0, '11'.repeat(28)).bech32 },
  }),
}));
vi.mock('@/constants', () => ({ CONFIGURED_NETWORK_ID: 0 }));
vi.mock('@/services/requests/userLogin', () => ({
  userLogin: login,
}));
const owner = rewardAddressFromKeyHash(0, '11'.repeat(28));
const other = rewardAddressFromKeyHash(0, '22'.repeat(28));
beforeEach(() => {
  storage.clear();
  login.mockReset().mockResolvedValue({
    session: {
      stakeKey: owner.bech32,
      loginMethod: AuthMethod.HOT_WALLET,
      expiresAt: '2099-01-01',
    },
  });
  sessionApi.getAuthSession.mockReset().mockResolvedValue({
    stakeKey: owner.bech32,
    loginMethod: AuthMethod.HOT_WALLET,
    expiresAt: '2099-01-01',
  });
  sessionApi.logoutSession.mockReset().mockResolvedValue(undefined);
});
function fixture(method = AuthMethod.HOT_WALLET) {
  const service = new AuthenticationService();
  const raw = {
    getNetworkId: vi.fn().mockResolvedValue(0),
    getRewardAddresses: vi.fn().mockResolvedValue([owner.hex]),
    signTx: vi.fn().mockResolvedValue('signed'),
  } as unknown as CardanoApiWallet;
  const result = {
    success: true,
    accountInfo: {
      address: '',
      addressBech32: '',
      stakeKeyBech32: owner.bech32,
      loginCredentials: { signature: 's', key: 'k' },
    },
    walletApi: method === AuthMethod.HOT_WALLET ? raw : undefined,
  };
  const disconnect = vi.fn().mockResolvedValue(undefined);
  service.registerProvider(method, {
    connect: async () => result,
    reconnect: async () => result,
    disconnect,
    getAccountInfo: async () => result.accountInfo,
    isConnected: () => true,
  } as any);
  return { service, raw, disconnect, result };
}
test('invalidation clears session synchronously and notifies the auth context once', async () => {
  const { service, raw, disconnect } = fixture();
  const changed = vi.fn();
  service.onWalletSessionChange(changed);
  const result = await service.authenticate(AuthMethod.HOT_WALLET);
  vi.mocked(raw.getRewardAddresses).mockResolvedValue([other.hex]);
  await expect(result.walletApi!.signTx('tx')).rejects.toThrow();
  expect(service.getActiveProviderName()).toBeNull();
  expect(service.getWalletApi()).toBeUndefined();
  expect(disconnect).toHaveBeenCalledOnce();
  expect(changed).toHaveBeenCalledOnce();
});
test('disconnect revokes APIs retained by an open transaction dialog', async () => {
  const { service, raw } = fixture();
  const result = await service.authenticate(AuthMethod.HOT_WALLET);
  await service.disconnect();
  await expect(result.walletApi!.signTx('tx')).rejects.toThrow();
  expect(raw.signTx).not.toHaveBeenCalled();
});
test('CardanoSigner sessions never watch browser focus or query a wallet', async () => {
  const { service, raw } = fixture(AuthMethod.CARDANO_SIGNER);
  const focus = vi.spyOn(window, 'addEventListener');
  await service.authenticate(AuthMethod.CARDANO_SIGNER);
  expect(focus).not.toHaveBeenCalledWith('focus', expect.anything());
  expect(raw.getRewardAddresses).not.toHaveBeenCalled();
  focus.mockRestore();
  await service.disconnect();
});

test('silent reconnect never reuses a previous account token for the newly selected account', async () => {
  const { service, raw, result } = fixture();
  storage.set('provider', AuthMethod.HOT_WALLET);
  result.accountInfo.stakeKeyBech32 = other.bech32;
  vi.mocked(raw.getRewardAddresses).mockResolvedValue([other.hex]);
  const changed = vi.fn();
  service.onWalletSessionChange(changed);
  expect((await service.reconnect()).success).toBe(false);
  expect(sessionApi.logoutSession).toHaveBeenCalled();
  expect(changed).toHaveBeenCalledWith({
    reason: 'account_changed',
    stakeAddress: owner.bech32,
  });
  expect(service.getActiveProviderName()).toBeNull();
});

test('same-account silent reconnect publishes only a guarded API', async () => {
  const { service, raw } = fixture();
  storage.set('provider', AuthMethod.HOT_WALLET);
  const result = await service.reconnect();
  expect(result.success).toBe(true);
  vi.mocked(raw.getRewardAddresses).mockResolvedValue([other.hex]);
  await expect(result.walletApi!.signTx('tx')).rejects.toThrow();
  expect(raw.signTx).not.toHaveBeenCalled();
});

test('failed reauthentication revokes an earlier API instead of leaving hidden session authority', async () => {
  const { service, raw } = fixture();
  const first = await service.authenticate(AuthMethod.HOT_WALLET);
  login.mockRejectedValueOnce(new Error('Verification rejected'));
  expect((await service.authenticate(AuthMethod.HOT_WALLET)).success).toBe(
    false,
  );
  expect(service.getActiveProviderName()).toBeNull();
  expect(sessionApi.logoutSession).toHaveBeenCalled();
  await expect(first.walletApi!.signTx('tx')).rejects.toThrow();
  expect(raw.signTx).not.toHaveBeenCalled();
});

test('signed-out reconnect never requests a new signature or silently logs in', async () => {
  const { service } = fixture();
  sessionApi.getAuthSession.mockRejectedValueOnce(new Error('401'));
  expect((await service.reconnect()).success).toBe(false);
  expect(login).not.toHaveBeenCalled();
});

test('logout waits for pending login and clears its late cookie', async () => {
  const { service } = fixture(AuthMethod.CARDANO_SIGNER);
  let complete!: (value: unknown) => void;
  login.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        complete = resolve;
      }),
  );
  const pending = service.authenticate(AuthMethod.CARDANO_SIGNER);
  await vi.waitFor(() => expect(login).toHaveBeenCalled());
  const signingOut = service.disconnect();
  expect(service.getActiveProviderName()).toBeNull();
  expect(sessionApi.logoutSession).not.toHaveBeenCalled();
  complete({ session: {} });
  await signingOut;
  expect((await pending).success).toBe(false);
  expect(sessionApi.logoutSession).toHaveBeenCalledOnce();
});

test('blocked browser storage cannot prevent cookie logout', async () => {
  const { service } = fixture();
  const remove = vi
    .spyOn(Storage.prototype, 'removeItem')
    .mockImplementation(() => {
      throw new DOMException('Storage disabled', 'SecurityError');
    });
  try {
    await service.disconnect();
    expect(sessionApi.logoutSession).toHaveBeenCalledOnce();
  } finally {
    remove.mockRestore();
  }
});

test.each([AuthMethod.HOT_WALLET, AuthMethod.CARDANO_SIGNER])(
  '%s forwards only boolean consent and retains server expiry',
  async (method) => {
    for (const rememberMe of [undefined, false, true]) {
      const { service } = fixture(method);
      login.mockClear();
      const result = await service.authenticate(method, {
        rememberMe,
        challenge: { challengeId: 'fresh' },
        expiresIn: '100y',
      });
      expect(result.success).toBe(true);
      expect(login).toHaveBeenCalledWith({
        stakeKey: owner.bech32,
        signature: 's',
        signatureKey: 'k',
        method,
        rememberMe: rememberMe === true,
        ...(method === AuthMethod.CARDANO_SIGNER
          ? { challengeId: 'fresh' }
          : {}),
      });
      expect(result.session?.expiresAt).toBe('2099-01-01');
      await service.disconnect();
    }
  },
);

test('account authentication and sign-out never read, write or clear site preferences', async () => {
  const { updatePreferences, getPreferencesSnapshot } =
    await import('@/lib/preferences/store');
  window.matchMedia = vi.fn().mockReturnValue({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  });
  updatePreferences({
    theme: 'dark',
    language: 'sw',
    governanceActionView: 'govtool',
  });
  const entry = localStorage.getItem('1694.preferences');
  const read = vi.spyOn(Storage.prototype, 'getItem');
  const write = vi.spyOn(Storage.prototype, 'setItem');
  const remove = vi.spyOn(Storage.prototype, 'removeItem');
  try {
    const { service } = fixture();
    await service.authenticate(AuthMethod.HOT_WALLET);
    await service.disconnect();
    expect(read.mock.calls.some(([key]) => key === '1694.preferences')).toBe(
      false,
    );
    expect(write.mock.calls.some(([key]) => key === '1694.preferences')).toBe(
      false,
    );
    expect(remove.mock.calls.some(([key]) => key === '1694.preferences')).toBe(
      false,
    );
    expect(getPreferencesSnapshot().preferences).toMatchObject({
      theme: 'dark',
      language: 'sw',
      governanceActionView: 'govtool',
    });
    expect(localStorage.getItem('1694.preferences')).toBe(entry);
  } finally {
    read.mockRestore();
    write.mockRestore();
    remove.mockRestore();
  }
});
