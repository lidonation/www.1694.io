import { beforeEach, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  post: vi.fn(),
  delete: vi.fn(),
  signData: vi.fn(),
  getRewardAddresses: vi.fn(),
}));
vi.mock('@/constants', () => ({ CONFIGURED_NETWORK_ID: 0 }));
vi.mock('@/services/axiosInstance', () => ({
  default: { post: mocks.post, delete: mocks.delete },
}));

import {
  endGovernanceSession,
  getRoleWallet,
  readGovernanceIdentity,
  signInForGovernance,
} from '@/auth/governanceSession';
import { addressHexToBech32 } from '@/lib/cardano/address';
import type { CardanoApiWallet } from '@/models/wallet';

const reward = `e0${'11'.repeat(28)}`;
const wallet = {
  getNetworkId: async () => 0,
  getRewardAddresses: mocks.getRewardAddresses,
  cip95: {
    getPubDRepKey: async () => '37'.repeat(32),
    signData: mocks.signData,
  },
} as unknown as CardanoApiWallet;

beforeEach(() => {
  vi.resetAllMocks();
  mocks.getRewardAddresses.mockResolvedValue([reward]);
  mocks.signData.mockResolvedValue({ key: 'a4', signature: '84' });
});

test('reports a missing stake key instead of a decoding failure', async () => {
  mocks.getRewardAddresses.mockResolvedValue([]);
  await expect(readGovernanceIdentity(wallet, 'delegator')).rejects.toThrow(
    'wallet_credential_missing',
  );
});

test('does not ask a different wallet account for a role signature', async () => {
  const stakeAddress = addressHexToBech32(`e0${'22'.repeat(28)}`);
  await expect(
    signInForGovernance(wallet, 'delegator', {
      stakeAddress,
      signal: new AbortController().signal,
    }),
  ).rejects.toThrow('account_changed');
  expect(mocks.post).not.toHaveBeenCalled();
  expect(mocks.signData).not.toHaveBeenCalled();
});

test('signs the challenge with the key behind the proven credential', async () => {
  mocks.post.mockImplementation(async (url: string, body: object) => ({
    data: url.endsWith('/challenge')
      ? { ...body, challengeId: 'id', dataHex: 'aabb', networkId: 0 }
      : { ...body, expiresAt: '2099-01-01' },
  }));
  const session = await signInForGovernance(wallet, 'delegator');
  expect(mocks.signData).toHaveBeenCalledWith(reward, 'aabb');
  expect(session.credential).toMatch(/^stake_test1/);
  expect(mocks.post).toHaveBeenLastCalledWith(
    '/auth/governance/login',
    expect.objectContaining({ challengeId: 'id', signatureKey: 'a4' }),
  );
});

test('a DRep can sign just the selected role without starting a stake account session', async () => {
  const { credential } = await readGovernanceIdentity(wallet, 'drep');
  mocks.getRewardAddresses.mockResolvedValue([]);
  mocks.post.mockImplementation(async (url: string, body: object) => ({
    data: url.endsWith('/challenge')
      ? { ...body, challengeId: 'id', dataHex: 'aabb', networkId: 0 }
      : { ...body, expiresAt: '2099-01-01' },
  }));
  await expect(
    signInForGovernance(wallet, 'drep', {
      expectedCredential: credential,
      signal: new AbortController().signal,
    }),
  ).resolves.toMatchObject({ role: 'drep', credential });
  expect(mocks.getRewardAddresses).not.toHaveBeenCalled();
  expect(mocks.post.mock.calls.map(([url]) => url)).toEqual([
    '/auth/governance/challenge',
    '/auth/governance/login',
  ]);
  expect(mocks.signData).toHaveBeenCalledTimes(1);
  expect(getRoleWallet({ role: 'drep', credential })).toBe(wallet);
  expect(
    getRoleWallet({ role: 'drep', credential: 'another' }),
  ).toBeUndefined();
  await endGovernanceSession();
  expect(getRoleWallet({ role: 'drep', credential })).toBeUndefined();
});

test('a changed DRep key is rejected before the role challenge', async () => {
  await expect(
    signInForGovernance(wallet, 'drep', {
      expectedCredential: 'stale',
      signal: new AbortController().signal,
    }),
  ).rejects.toThrow('account_changed');
  expect(mocks.post).not.toHaveBeenCalled();
  expect(mocks.signData).not.toHaveBeenCalled();
});

for (const cancelledRead of [2, 3, 4, 5]) {
  test(`cancelling a stake-less DRep at identity read ${cancelledRead} stops the next side effect`, async () => {
    const controller = new AbortController();
    let reads = 0;
    const drepWallet = {
      ...wallet,
      cip95: {
        ...wallet.cip95,
        getPubDRepKey: async () => {
          if (++reads === cancelledRead) controller.abort();
          return '37'.repeat(32);
        },
      },
    };
    mocks.post.mockImplementation(async (url: string, body: object) => ({
      data: url.endsWith('/challenge')
        ? { ...body, challengeId: 'id', dataHex: 'aabb', networkId: 0 }
        : { ...body, expiresAt: '2099-01-01' },
    }));
    await expect(
      signInForGovernance(drepWallet, 'drep', {
        signal: controller.signal,
      }),
    ).rejects.toThrow();
    const expectedPosts = [];
    if (cancelledRead > 2) expectedPosts.push('/auth/governance/challenge');
    if (cancelledRead === 5) expectedPosts.push('/auth/governance/login');
    expect(mocks.post.mock.calls.map(([url]) => url)).toEqual(expectedPosts);
    expect(mocks.signData).toHaveBeenCalledTimes(cancelledRead >= 4 ? 1 : 0);
    expect(mocks.delete).toHaveBeenCalledTimes(cancelledRead === 5 ? 1 : 0);
  });
}

test.each([
  ['keyholder', `60${'11'.repeat(28)}`],
  ['stakeholder', reward],
] as const)(
  'signs as %s in a CIP-30-only wallet',
  async (role, signingAddress) => {
    mocks.post.mockImplementation(async (url: string, body: object) => ({
      data: url.endsWith('/challenge')
        ? { ...body, challengeId: 'id', dataHex: 'aabb', networkId: 0 }
        : { ...body, expiresAt: '2099-01-01' },
    }));
    const api = {
      ...wallet,
      cip95: undefined,
      getChangeAddress: async () => signingAddress,
      signData: mocks.signData,
    };
    await expect(signInForGovernance(api, role)).resolves.toMatchObject({
      role,
      credential: addressHexToBech32(signingAddress),
    });
    expect(mocks.signData).toHaveBeenCalledExactlyOnceWith(
      signingAddress,
      'aabb',
    );
    if (role === 'keyholder')
      expect(mocks.getRewardAddresses).not.toHaveBeenCalled();
  },
);
