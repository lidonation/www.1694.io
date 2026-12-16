import { beforeEach, expect, test, vi } from 'vitest';
import { CardanoMeshProvider } from '@/auth/providers/cardanoMeshProvider';
import { AuthenticationService } from '@/auth/authService';
import { AuthMethod } from '../../../types/auth';
vi.mock('@/lib/cardano/address', async (original) => ({
  ...(await original<typeof import('@/lib/cardano/address')>()),
  addressHexToBech32: () => 'stake1test',
}));

const mocks = vi.hoisted(() => ({
  enable: vi.fn(),
  login: vi.fn(),
  save: vi.fn(),
  signData: vi.fn(),
  requestChallenge: vi.fn(),
  getNetworkId: vi.fn(),
}));
vi.mock('@meshsdk/core', () => ({ BrowserWallet: { enable: mocks.enable } }));
vi.mock('@/services/requests/authSession', () => ({
  logoutSession: vi.fn(),
  getAuthSession: vi.fn(),
}));
vi.mock('@/services/requests/browserWalletChallenge', () => ({
  requestBrowserWalletChallenge: mocks.requestChallenge,
}));
vi.mock('@/services/requests/userLogin', () => ({ userLogin: mocks.login }));
vi.mock('@/services/requests/getDRepRegStatus', () => ({
  getDRepRegStatus: vi.fn(),
}));
vi.mock('@/constants', () => ({ CONFIGURED_NETWORK_ID: 1 }));
vi.mock('@/lib', () => ({
  setItemToLocalStorage: mocks.save,
  removeItemFromLocalStorage: vi.fn(),
  getItemFromLocalStorage: vi.fn(),
  convertAddressToBech32: (value: string) =>
    value === 'rewardHex' ? 'stake1test' : 'addr1test',
  fromBech32ToHex: vi.fn(),
  WALLET_LS_KEY: 'wallet',
  ACTIVE_PROVIDER_LS_KEY: 'activeProvider',
}));

beforeEach(() => {
  vi.resetAllMocks();
  mocks.getNetworkId.mockResolvedValue(1);
  mocks.requestChallenge.mockResolvedValue({
    challengeId: 'fresh',
    dataHex: 'aabb',
    stakeAddress: 'stake1test',
    networkId: 1,
  });
  mocks.signData.mockResolvedValue({ signature: 'signature', key: 'key' });
  mocks.enable.mockResolvedValue({
    getNetworkId: mocks.getNetworkId,
    getLovelace: async () => '42',
  });
  window.cardano = {
    eternl: {
      enable: vi.fn().mockResolvedValue({
        getNetworkId: mocks.getNetworkId,
        getChangeAddress: async () => 'addressHex',
        getRewardAddresses: async () => ['rewardHex'],
        signData: mocks.signData,
      }),
    },
  } as unknown as typeof window.cardano;
  mocks.login.mockResolvedValue({ access_token: 'token' });
});

test('reports connection, then challenge signing with the actual stake address', async () => {
  const onProgress = vi.fn();
  const result = await new CardanoMeshProvider().connect({
    walletName: 'eternl',
    onProgress,
  });
  expect(result.success).toBe(true);
  expect(result.accountInfo?.stakeKey).toBe('rewardHex');
  expect(onProgress.mock.calls.map(([p]) => p)).toEqual([
    { step: 'connecting' },
    { step: 'signing', stakeAddress: 'stake1test' },
  ]);
  expect(mocks.signData).toHaveBeenCalledWith('rewardHex', 'aabb');
});

test('account-only login signs its stake challenge via CIP-95 when enabled', async () => {
  const extension = window.cardano.eternl;
  extension.supportedExtensions = [{ cip: 95 }];
  const wallet = await extension.enable();
  const cip95 = {
    signData: vi.fn().mockResolvedValue({ signature: 'signature', key: 'key' }),
    getPubDRepKey: async () => '',
    getRegisteredPubStakeKeys: async () => [],
    getUnregisteredPubStakeKeys: async () => [],
  };
  vi.mocked(extension.enable).mockImplementation(async (options) =>
    options?.extensions.some(({ cip }) => cip === 95)
      ? { ...wallet, cip95 }
      : wallet,
  );
  const result = await new CardanoMeshProvider().connect('eternl');
  expect(result.success).toBe(true);
  expect(result.walletApi?.cip95).toBe(cip95);
  expect(cip95.signData).toHaveBeenCalledExactlyOnceWith('rewardHex', 'aabb');
  expect(mocks.signData).not.toHaveBeenCalled();
});

test('wrong-network outcome retains wallet and expected network, without signing', async () => {
  mocks.getNetworkId.mockResolvedValue(0);
  const result = await new CardanoMeshProvider().connect('eternl');
  expect(result.outcome).toEqual({
    kind: 'wrong_network',
    walletNetwork: 0,
    expectedNetwork: 1,
  });
  expect(mocks.signData).not.toHaveBeenCalled();
});

test.each([
  { code: -3, info: 'User refused' },
  new Error(
    '[BrowserWallet] An error occurred during enable: {"code":-3,"info":"User refused"}.',
  ),
])(
  'declining connection does not open a second permission request (%j)',
  async (error) => {
    mocks.enable.mockRejectedValue(error);
    const provider = new CardanoMeshProvider();
    expect((await provider.connect('eternl')).outcome).toEqual({
      kind: 'declined',
      step: 'connecting',
    });
    expect(mocks.enable).toHaveBeenCalledTimes(1);
    expect(provider.isConnected()).toBe(false);
  },
);

test('signature decline has its own typed outcome and a clean retry', async () => {
  mocks.signData.mockRejectedValueOnce({ code: 3, info: 'User declined' });
  const provider = new CardanoMeshProvider();
  expect((await provider.connect('eternl')).outcome).toEqual({
    kind: 'declined',
    step: 'signing',
  });
  expect(provider.isConnected()).toBe(false);
  expect((await provider.connect('eternl')).success).toBe(true);
});

test('service preserves typed failures and classifies verification rejection', async () => {
  const service = new AuthenticationService();
  const provider = new CardanoMeshProvider();
  service.registerProvider(AuthMethod.HOT_WALLET, provider);
  mocks.getNetworkId.mockResolvedValueOnce(0);
  expect(
    (await service.authenticate(AuthMethod.HOT_WALLET, 'eternl')).outcome?.kind,
  ).toBe('wrong_network');
  expect(mocks.login).not.toHaveBeenCalled();
  mocks.login.mockRejectedValueOnce(new Error('Rejected signature'));
  expect(
    (await service.authenticate(AuthMethod.HOT_WALLET, 'eternl')).outcome?.kind,
  ).toBe('verification_failed');
  expect(mocks.save).not.toHaveBeenCalledWith(
    'loginToken1694',
    expect.anything(),
  );
});

test('cancelling while wallet or verification is pending never stores a login token', async () => {
  const service = new AuthenticationService();
  service.registerProvider(AuthMethod.HOT_WALLET, new CardanoMeshProvider());
  for (const phase of ['wallet', 'verification']) {
    const abort = new AbortController();
    let release!: (value: unknown) => void;
    const wait = new Promise((resolve) => {
      release = resolve;
    });
    if (phase === 'wallet')
      mocks.signData.mockImplementationOnce(async () => {
        abort.abort();
        return wait;
      });
    else
      mocks.login.mockImplementationOnce(async () => {
        abort.abort();
        return wait;
      });
    const result = service.authenticate(AuthMethod.HOT_WALLET, {
      walletName: 'eternl',
      signal: abort.signal,
    });
    await vi.waitFor(() => expect(abort.signal.aborted).toBe(true));
    expect((await result).outcome?.kind).toBe('cancelled');
    release(
      phase === 'wallet'
        ? { signature: 'sig', key: 'key' }
        : { access_token: 'late-token' },
    );
    expect((await result).outcome?.kind).toBe('cancelled');
    expect(service.getActiveProviderName()).toBeNull();
  }
  expect(
    mocks.save.mock.calls.some(([, value]) => value === 'late-token'),
  ).toBe(false);
});

test('a superseded wallet attempt cannot clear the newer wallet or active provider', async () => {
  const service = new AuthenticationService();
  const provider = new CardanoMeshProvider();
  service.registerProvider(AuthMethod.HOT_WALLET, provider);
  let release!: (value: unknown) => void;
  mocks.signData.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        release = resolve;
      }),
  );
  const old = service.authenticate(AuthMethod.HOT_WALLET, 'eternl');
  await vi.waitFor(() => expect(release).toBeDefined());
  const current = await service.authenticate(AuthMethod.HOT_WALLET, 'eternl');
  expect(current.success, JSON.stringify(current)).toBe(true);
  release({ signature: 'old-signature', key: 'key' });
  expect((await old).outcome?.kind).toBe('cancelled');
  expect(provider.isConnected()).toBe(true);
  expect(service.getActiveProviderName()).toBe(AuthMethod.HOT_WALLET);
  expect(mocks.login).toHaveBeenCalledTimes(1);
});

test('CardanoSigner forwards only the fresh challenge and returns protocol failures without saving a token', async () => {
  const service = new AuthenticationService();
  const disconnect = vi.fn();
  service.registerProvider(AuthMethod.CARDANO_SIGNER, {
    connect: async () => ({
      success: true,
      accountInfo: {
        address: '',
        addressBech32: '',
        stakeKeyBech32: 'stake1signer',
        loginCredentials: { signature: '84', key: 'a4' },
      },
    }),
    disconnect,
    getAccountInfo: async () => null,
    isConnected: () => false,
  });
  const options = { challenge: { challengeId: 'fresh-id' } };
  mocks.login.mockRejectedValueOnce({
    response: { data: { code: 'challenge_expired' } },
  });
  expect(
    await service.authenticate(AuthMethod.CARDANO_SIGNER, options),
  ).toMatchObject({ success: false, errorCode: 'challenge_expired' });
  expect(mocks.login).toHaveBeenCalledWith(
    expect.objectContaining({
      method: 'cardano_signer',
      challengeId: 'fresh-id',
      stakeKey: 'stake1signer',
    }),
  );
  expect(disconnect).toHaveBeenCalledOnce();
  expect(mocks.save).not.toHaveBeenCalled();
  mocks.login.mockResolvedValueOnce({ access_token: 'fresh-session' });
  expect(
    await service.authenticate(AuthMethod.CARDANO_SIGNER, options),
  ).toMatchObject({ success: true });
  expect(mocks.save.mock.calls).toEqual([['activeProvider', 'cardano_signer']]);
});
