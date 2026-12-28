import { beforeEach, expect, test, vi } from 'vitest';
import { AuthenticationService } from '@/auth/authService';
import { AuthMethod } from '../../../types/auth';
import {
  drepKeyHashToBech32,
  rewardAddressFromKeyHash,
} from '@/lib/cardano/address';
import type { CardanoApiWallet } from '@/models/wallet';
const claims = vi.hoisted(() => vi.fn());
const registration = vi.hoisted(() => vi.fn());
vi.mock('@/services/requests/getSessionClaimedProfiles', () => ({
  getSessionClaimedProfiles: claims,
}));
vi.mock('@/services/requests/getDRepRegStatus', () => ({
  getDRepRegStatus: registration,
}));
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
  claims.mockReset().mockResolvedValue([]);
  registration.mockReset().mockResolvedValue({ registered: false });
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

test.each(['ended', 'never started'])(
  'reconnect with a session that %s never requests a new signature or silently logs in',
  async (session) => {
    const { service } = fixture();
    if (session === 'ended')
      sessionApi.getAuthSession.mockRejectedValueOnce(new Error('401'));
    else sessionApi.getAuthSession.mockResolvedValueOnce(null);
    expect((await service.reconnect()).success).toBe(false);
    expect(service.isConnected()).toBe(false);
    expect(login).not.toHaveBeenCalled();
  },
);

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

const drepId = drepKeyHashToBech32('aa'.repeat(28));
function signerFixture() {
  const signerSession = {
    stakeKey: owner.bech32,
    loginMethod: AuthMethod.CARDANO_SIGNER,
    expiresAt: '2099-01-01',
  };
  login.mockResolvedValue({ session: signerSession });
  sessionApi.getAuthSession.mockResolvedValue(signerSession);
  return fixture(AuthMethod.CARDANO_SIGNER).service;
}

test.each(['login', 'restore'])(
  'Cardano Signer %s recognizes its linked registered DRep',
  async (entry) => {
    const service = signerFixture();
    claims.mockResolvedValue([
      { claimedDRepBech32: drepId, voterStakeKey: owner.bech32 },
    ]);
    registration.mockResolvedValue({ registered: true });
    const account =
      entry === 'login'
        ? await service.authenticate(AuthMethod.CARDANO_SIGNER)
        : await service.reconnect();
    const identity = {
      isDRep: true,
      dRepIdBech32: drepId,
      dRepKeyHash: 'aa'.repeat(28),
    };
    expect(account.accountInfo?.dRepInfo).toMatchObject(identity);
    expect((await service.getAccountInfo())?.dRepInfo).toMatchObject(identity);
    expect(account.walletApi).toBeUndefined();
  },
);

test('Cardano Signer does not use another stake account’s claim', async () => {
  const service = signerFixture();
  claims.mockResolvedValue([
    { claimedDRepBech32: drepId, voterStakeKey: other.bech32 },
  ]);
  expect(
    (await service.authenticate(AuthMethod.CARDANO_SIGNER)).accountInfo
      ?.dRepInfo?.isDRep,
  ).not.toBe(true);
  expect(registration).not.toHaveBeenCalled();
});

test.each([false, 'unavailable'])(
  'Cardano Signer keeps the stake session when DRep registration is %s',
  async (status) => {
    const service = signerFixture();
    claims.mockResolvedValue([
      { claimedDRepBech32: drepId, voterStakeKey: owner.bech32 },
    ]);
    if (status === false)
      registration.mockResolvedValue({ registered: false, retired: true });
    else registration.mockRejectedValue(new Error('Unavailable'));
    const result = await service.authenticate(AuthMethod.CARDANO_SIGNER);
    expect(result.success).toBe(true);
    expect(result.accountInfo?.dRepInfo?.isDRep).not.toBe(true);
  },
);

test('Cardano Signer does not guess when more than one DRep is linked', async () => {
  const service = signerFixture();
  claims.mockResolvedValue(
    [drepId, drepKeyHashToBech32('bb'.repeat(28))].map((id) => ({
      claimedDRepBech32: id,
      voterStakeKey: owner.bech32,
    })),
  );
  const result = await service.authenticate(AuthMethod.CARDANO_SIGNER);
  expect(result.success).toBe(true);
  expect(result.accountInfo?.dRepInfo?.isDRep).not.toBe(true);
  expect(registration).not.toHaveBeenCalled();
});

// "Keep me signed in" holds a two-week cookie: a wallet that cannot answer the
// silent reconnect on this page load must not end it.
test.each([
  ['a locked or slow wallet', { success: false, outcome: { kind: 'failed' } }],
  [
    'a declined silent connect',
    { success: false, outcome: { kind: 'declined' } },
  ],
])(
  '%s keeps the remembered server session for the next load',
  async (_case, failure) => {
    const { service, disconnect } = fixture();
    service.registerProvider(AuthMethod.HOT_WALLET, {
      connect: async () => failure,
      reconnect: async () => failure,
      disconnect,
      getAccountInfo: async () => null,
      isConnected: () => false,
    } as any);
    expect((await service.reconnect()).success).toBe(false);
    expect(sessionApi.logoutSession).not.toHaveBeenCalled();
    expect(disconnect).not.toHaveBeenCalled();
    expect(service.getActiveProviderName()).toBeNull();
  },
);

test('a session read that fails on the network is not a sign-out', async () => {
  const { service } = fixture();
  sessionApi.getAuthSession.mockRejectedValueOnce(new Error('Network Error'));
  expect((await service.reconnect()).success).toBe(false);
  expect(sessionApi.logoutSession).not.toHaveBeenCalled();
});

test('a wallet on the wrong network still ends the sign-in', async () => {
  const { service, disconnect } = fixture();
  const wrong = {
    success: false,
    outcome: { kind: 'wrong_network', walletNetwork: 1, expectedNetwork: 0 },
  };
  service.registerProvider(AuthMethod.HOT_WALLET, {
    connect: async () => wrong,
    reconnect: async () => wrong,
    disconnect,
    getAccountInfo: async () => null,
    isConnected: () => false,
  } as any);
  expect((await service.reconnect()).success).toBe(false);
  await vi.waitFor(() => expect(sessionApi.logoutSession).toHaveBeenCalled());
});

test('switching a role-only browser wallet clears the role and requests logout', async () => {
  const service = new AuthenticationService();
  const clearRole = vi.fn();
  const changed = vi.fn();
  const remove = service.onWalletSessionChange(changed);
  let matches = true;
  const wallet = {
    getNetworkId: vi.fn().mockResolvedValue(0),
  } as unknown as CardanoApiWallet;
  try {
    service.watchBrowserRole(
      wallet,
      owner.bech32,
      async () => matches,
      clearRole,
    );
    matches = false;
    window.dispatchEvent(new Event('focus'));
    await vi.waitFor(() =>
      expect(sessionApi.logoutSession).toHaveBeenCalledOnce(),
    );
    expect(clearRole).toHaveBeenCalledOnce();
    expect(changed).toHaveBeenCalledWith(
      expect.objectContaining({ reason: 'account_changed' }),
    );
  } finally {
    remove();
    service.unwatchBrowserRole();
  }
});
