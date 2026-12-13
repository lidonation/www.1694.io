import { beforeEach, expect, test, vi } from 'vitest';
import { probeWalletRoles } from '@/auth/probeWalletRoles';
import { addressHexToBech32, drepKeyHashToBech32 } from '@/lib/cardano/address';
import type { CardanoApiWallet } from '@/models/wallet';

const mocks = vi.hoisted(() => ({ get: vi.fn(), enable: vi.fn() }));
vi.mock('@/constants', () => ({ CONFIGURED_NETWORK_ID: 0 }));
vi.mock('@/services/axiosInstance', () => ({ default: { get: mocks.get } }));
const reward = `e0${'11'.repeat(28)}`;
const api = {
  getNetworkId: vi.fn(),
  getRewardAddresses: vi.fn(),
  signData: vi.fn(),
  cip95: { getPubDRepKey: vi.fn(), signData: vi.fn() },
} as unknown as CardanoApiWallet;

beforeEach(() => {
  vi.resetAllMocks();
  window.cardano = {
    eternl: { enable: mocks.enable },
  } as unknown as typeof window.cardano;
  mocks.enable.mockResolvedValue(api);
  vi.mocked(api.getNetworkId).mockResolvedValue(0);
  vi.mocked(api.getRewardAddresses).mockResolvedValue([reward]);
  vi.mocked(api.cip95.getPubDRepKey).mockResolvedValue('37'.repeat(32));
  mocks.get.mockImplementation(async (path: string) => ({
    data: path.endsWith('/delegation')
      ? { drep_raw: drepKeyHashToBech32('22'.repeat(28)) }
      : { registered: true },
  }));
});

test('enables both eligible browser roles without signing', async () => {
  const result = await probeWalletRoles('eternl', new AbortController().signal);
  expect(result.roles).toMatchObject({
    delegator: addressHexToBech32(reward),
    drep: expect.stringMatching(/^drep1/),
    failed: false,
  });
  expect(api.signData).not.toHaveBeenCalled();
  expect(api.cip95.signData).not.toHaveBeenCalled();
});

test('retains the account-only path when the wallet rejects CIP-95 enable', async () => {
  const { cip95: _cip95, ...accountApi } = api;
  mocks.enable
    .mockRejectedValueOnce({ code: -1 })
    .mockResolvedValueOnce(accountApi);
  const result = await probeWalletRoles('eternl', new AbortController().signal);
  expect(mocks.enable.mock.calls).toEqual([
    [{ extensions: [{ cip: 95 }] }],
    [],
  ]);
  expect(result.roles).toMatchObject({
    stakeAddress: addressHexToBech32(reward),
    failed: false,
  });
  expect(result.roles?.delegator).toBeUndefined();
  expect(result.roles?.drep).toBeUndefined();
  expect(mocks.get).not.toHaveBeenCalled();
  expect(api.signData).not.toHaveBeenCalled();
});

test('does not retry a refused connection', async () => {
  const refusal = { code: -3 };
  mocks.enable.mockRejectedValue(refusal);
  await expect(
    probeWalletRoles('eternl', new AbortController().signal),
  ).rejects.toBe(refusal);
  expect(mocks.enable).toHaveBeenCalledTimes(1);
});

test('does not open a wallet prompt for an already cancelled attempt', async () => {
  const controller = new AbortController();
  controller.abort();
  await expect(probeWalletRoles('eternl', controller.signal)).rejects.toThrow();
  expect(mocks.enable).not.toHaveBeenCalled();
});

test('does not fall back after cancellation during extension negotiation', async () => {
  const controller = new AbortController();
  mocks.enable.mockImplementationOnce(async () => {
    controller.abort();
    throw { code: -1 };
  });
  await expect(probeWalletRoles('eternl', controller.signal)).rejects.toThrow();
  expect(mocks.enable).toHaveBeenCalledTimes(1);
});

test('keeps independently verified roles when one eligibility lookup fails', async () => {
  mocks.get.mockImplementation(async (path: string) => {
    if (path.endsWith('/delegation')) throw new Error('unavailable');
    return { data: { registered: true } };
  });
  const result = await probeWalletRoles('eternl', new AbortController().signal);
  expect(result.roles).toMatchObject({
    drep: expect.stringMatching(/^drep1/),
    failed: true,
  });
  expect(result.roles?.delegator).toBeUndefined();
});

test('does not query eligibility on the wrong network', async () => {
  vi.mocked(api.getNetworkId).mockResolvedValue(1);
  expect(
    await probeWalletRoles('eternl', new AbortController().signal),
  ).toEqual({ network: 1 });
  expect(mocks.get).not.toHaveBeenCalled();
});
