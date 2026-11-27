import { beforeEach, expect, test, vi } from 'vitest';
import { CardanoSignerProvider } from '@/auth/providers/cardanoSignerProvider';
const mocks = vi.hoisted(() => ({
  profile: vi.fn(),
  addresses: vi.fn(),
  token: vi.fn(),
  decode: vi.fn(),
}));
vi.mock('@/services/requests/getProfileData', () => ({
  getProfileData: mocks.profile,
}));
vi.mock('@/services/requests/getRelatedPaymentAddrFromStakeAddr', () => ({
  getRelatedPaymentAddrFromStakeAddr: mocks.addresses,
}));
vi.mock('@/constants', () => ({ CONFIGURED_NETWORK_ID: 0 }));
vi.mock('@/lib', () => ({
  getItemFromLocalStorage: mocks.token,
  decodeToken: mocks.decode,
}));
vi.mock('@/lib/cardano/address', () => ({
  networkIdFromRewardAddress: () => 0,
  addressBech32ToHex: () => 'e0',
  toKeyHashHex: () => 'keyHash',
}));
const challenge = {
  challengeId: 'nonce',
  stakeAddress: 'stake_test1a',
  networkId: 0,
  dataHex: '00',
  expiresAt: '2099-01-01',
};
const response = JSON.stringify({ COSE_Sign1_hex: '84', COSE_Key_hex: 'a4' });
beforeEach(() => {
  vi.resetAllMocks();
  mocks.profile.mockResolvedValue({ isDrep: false });
  mocks.addresses.mockResolvedValue([]);
  mocks.token.mockReturnValue('jwt');
  mocks.decode.mockReturnValue({
    isExpired: false,
    decoded: { exp: 9999999999, stakeKey: challenge.stakeAddress },
  });
});
test('restores only a valid session, without a signature or a wallet extension', async () => {
  const provider = new CardanoSignerProvider();
  expect((await provider.reconnect({ silent: false })).success).toBe(false);
  expect(mocks.profile).not.toHaveBeenCalled();
  const restored = await provider.reconnect({ silent: true });
  expect(restored).toMatchObject({
    success: true,
    accountInfo: {
      stakeKeyBech32: challenge.stakeAddress,
      loginCredentials: null,
    },
  });
  await provider.disconnect();
  expect(provider.isConnected()).toBe(false);
  mocks.decode.mockReturnValueOnce({ isExpired: true, decoded: {} });
  expect((await provider.reconnect({ silent: true })).success).toBe(false);
});
test('a cancelled profile lookup cannot install a stale signed account', async () => {
  const provider = new CardanoSignerProvider();
  const abort = new AbortController();
  mocks.profile.mockImplementation(async () => {
    abort.abort();
    return {};
  });
  const result = await provider.connect({
    challenge,
    signatureJSON: response,
    signal: abort.signal,
  });
  expect(result).toMatchObject({ success: false, errorCode: 'cancelled' });
  expect(provider.isConnected()).toBe(false);
  expect(await provider.getAccountInfo()).toBeNull();
});

test('a slow restoration cannot replace a newer account connection', async () => {
  const provider = new CardanoSignerProvider();
  let oldProfile!: (value: unknown) => void;
  mocks.profile.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        oldProfile = resolve;
      }),
  );
  const restoring = provider.reconnect({ silent: true });
  const connected = await provider.connect({
    challenge,
    signatureJSON: response,
  });
  expect(connected.success).toBe(true);
  oldProfile({});
  expect((await restoring).success).toBe(false);
  expect((await provider.getAccountInfo())?.loginCredentials?.signature).toBe(
    '84',
  );
});
