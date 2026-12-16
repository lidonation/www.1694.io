import { beforeEach, expect, test, vi } from 'vitest';
import { createWalletSession } from '@/auth/walletSession';
import { rewardAddressFromKeyHash } from '@/lib/cardano/address';
import type { CardanoApiWallet } from '@/models/wallet';

const owner = rewardAddressFromKeyHash(0, '11'.repeat(28));
const other = rewardAddressFromKeyHash(0, '22'.repeat(28));
let raw: CardanoApiWallet;
let changed: ReturnType<
  typeof vi.fn<
    (change: import('@/auth/walletSession').WalletSessionChange) => void
  >
>;
let listeners: Map<string, () => void>;
beforeEach(() => {
  listeners = new Map();
  changed = vi.fn();
  raw = {
    getNetworkId: vi.fn().mockResolvedValue(0),
    getRewardAddresses: vi.fn().mockResolvedValue([owner.hex]),
    signData: vi.fn().mockResolvedValue('signature'),
    signTx: vi.fn().mockResolvedValue('witness'),
    submitTx: vi.fn().mockResolvedValue('txhash'),
    experimental: {
      on: vi.fn((event, listener) => listeners.set(event, listener)),
      off: vi.fn((event) => listeners.delete(event)),
      signTxs: vi.fn().mockResolvedValue(['witness']),
    },
    cip95: { signData: vi.fn().mockResolvedValue('cip95-signature') },
  } as unknown as CardanoApiWallet;
});
const session = () => createWalletSession(raw, owner.bech32, 0, changed);

test('matching identity permits signing without losing method receiver', async () => {
  raw.signTx = vi.fn(async function (this: CardanoApiWallet) {
    expect(this).toBe(raw);
    return 'witness';
  });
  const guard = session();
  expect(await guard.api.signTx('tx')).toBe('witness');
  expect(changed).not.toHaveBeenCalled();
  guard.stop();
});

test.each(['signData', 'signTx', 'submitTx', 'cip95', 'batch'])(
  'refuses %s before the wallet is asked when reward address changes',
  async (method) => {
    const guard = session();
    vi.mocked(raw.getRewardAddresses).mockResolvedValue([other.hex]);
    const action = () =>
      method === 'cip95'
        ? guard.api.cip95!.signData('a', 'p')
        : method === 'batch'
          ? guard.api.experimental.signTxs!([], true)
          : method === 'signData'
            ? guard.api.signData('a', 'p')
            : guard.api[method as 'signTx' | 'submitTx']('tx');
    await expect(action()).rejects.toThrow();
    expect(changed).toHaveBeenCalledOnce();
    expect(changed.mock.calls[0][0]).toMatchObject({
      reason: 'account_changed',
      stakeAddress: owner.bech32,
    });
    expect(raw.signData).not.toHaveBeenCalled();
    expect(raw.signTx).not.toHaveBeenCalled();
    expect(raw.submitTx).not.toHaveBeenCalled();
    expect(raw.cip95!.signData).not.toHaveBeenCalled();
    expect(raw.experimental.signTxs).not.toHaveBeenCalled();
    vi.mocked(raw.getRewardAddresses).mockResolvedValue([owner.hex]);
    await expect(action()).rejects.toThrow();
    guard.stop();
  },
);

test('account events and focus fallback invalidate once and unregister on stop', async () => {
  const guard = session();
  guard.observe();
  expect(listeners.has('accountChange')).toBe(true);
  vi.mocked(raw.getRewardAddresses).mockResolvedValue([other.hex]);
  listeners.get('accountChange')!();
  window.dispatchEvent(new Event('focus'));
  await vi.waitFor(() => expect(changed).toHaveBeenCalledOnce());
  guard.stop();
  expect(listeners.size).toBe(0);
});

test('wallet without events is checked on focus; matching focus does nothing', async () => {
  delete raw.experimental.on;
  const guard = session();
  guard.observe();
  window.dispatchEvent(new Event('focus'));
  await vi.waitFor(() => expect(raw.getRewardAddresses).toHaveBeenCalled());
  expect(changed).not.toHaveBeenCalled();
  vi.mocked(raw.getRewardAddresses).mockResolvedValue([other.hex]);
  window.dispatchEvent(new Event('focus'));
  await vi.waitFor(() => expect(changed).toHaveBeenCalledOnce());
  guard.stop();
});

test('network changes take precedence over reward address changes', async () => {
  const guard = session();
  vi.mocked(raw.getNetworkId).mockResolvedValue(1);
  await expect(guard.api.signTx('tx')).rejects.toThrow();
  expect(changed).toHaveBeenCalledWith({
    reason: 'wrong_network',
    stakeAddress: owner.bech32,
    walletNetwork: 1,
    expectedNetwork: 0,
  });
  guard.stop();
});

test.each([[], new Error('offline'), { code: -4 }])(
  'unreadable identity fails closed (%j)',
  async (value) => {
    const guard = session();
    if (Array.isArray(value))
      vi.mocked(raw.getRewardAddresses).mockResolvedValue(value);
    else vi.mocked(raw.getRewardAddresses).mockRejectedValue(value);
    await expect(guard.api.submitTx('tx')).rejects.toThrow();
    expect(raw.submitTx).not.toHaveBeenCalled();
    expect(changed).toHaveBeenCalledOnce();
    guard.stop();
  },
);

test('a signature pending during an account switch cannot be used afterward', async () => {
  let finish!: (value: string) => void;
  vi.mocked(raw.signTx).mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const guard = session();
  const signing = guard.api.signTx('tx');
  await vi.waitFor(() => expect(raw.signTx).toHaveBeenCalledOnce());
  vi.mocked(raw.getRewardAddresses).mockResolvedValue([other.hex]);
  finish('old-witness');
  await expect(signing).rejects.toThrow();
  expect(raw.submitTx).not.toHaveBeenCalled();
  guard.stop();
});

test('a network-change event revokes even when both networks report CIP-30 testnet id 0', async () => {
  const guard = session();
  guard.observe();
  listeners.get('networkChange')!();
  await vi.waitFor(() =>
    expect(changed).toHaveBeenCalledWith({
      reason: 'wrong_network',
      stakeAddress: owner.bech32,
      walletNetwork: 0,
      expectedNetwork: 0,
    }),
  );
  await expect(guard.api.signTx('tx')).rejects.toThrow();
  expect(raw.signTx).not.toHaveBeenCalled();
});

test('detects an in-place switch without focus or wallet events and stops polling after logout', async () => {
  vi.useFakeTimers();
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
  delete raw.experimental.on;
  const guard = session();
  try {
    guard.observe();
    vi.mocked(raw.getRewardAddresses).mockResolvedValue([other.hex]);
    await vi.advanceTimersByTimeAsync(5000);
    expect(changed).toHaveBeenCalledExactlyOnceWith({
      reason: 'account_changed',
      stakeAddress: owner.bech32,
    });
    await vi.advanceTimersByTimeAsync(10000);
    expect(raw.getRewardAddresses).toHaveBeenCalledOnce();
  } finally {
    guard.stop();
    vi.restoreAllMocks();
    vi.useRealTimers();
  }
});
