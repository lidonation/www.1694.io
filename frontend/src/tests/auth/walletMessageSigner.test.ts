import { expect, test, vi } from 'vitest';
import { walletMessageSigner } from '@/auth/walletMessageSigner';

const legacy = vi.fn().mockResolvedValue({ key: 'legacy', signature: 'proof' });
const cip95 = {
  getPubDRepKey: vi.fn(),
  getRegisteredPubStakeKeys: vi.fn(),
  getUnregisteredPubStakeKeys: vi.fn(),
  signData: vi.fn(function (this: unknown) {
    expect(this).toBe(cip95);
    return Promise.resolve({ key: 'governance', signature: 'proof' });
  }),
};

test('uses CIP-95 when available without losing the method receiver', async () => {
  await expect(
    walletMessageSigner({ cip95, signData: legacy })?.('address', 'payload'),
  ).resolves.toMatchObject({ key: 'governance' });
  expect(legacy).not.toHaveBeenCalled();
});

test.each([3, -3, -4, 1])(
  'does not open a second prompt after wallet error %s',
  async (code) => {
    legacy.mockClear();
    cip95.signData.mockRejectedValueOnce({ code });
    await expect(
      walletMessageSigner({ cip95, signData: legacy })?.('address', 'payload'),
    ).rejects.toEqual({ code });
    expect(legacy).not.toHaveBeenCalled();
  },
);

test('allows address compatibility but never sends a required CIP-95 proof to CIP-30', async () => {
  expect(
    walletMessageSigner({ signData: legacy }, 'require-cip95'),
  ).toBeUndefined();
  await expect(
    walletMessageSigner({ signData: legacy })?.('address', 'payload'),
  ).resolves.toMatchObject({ key: 'legacy' });
  await expect(
    walletMessageSigner({ cip95, signData: legacy }, 'legacy-cip30')?.(
      'address',
      'payload',
    ),
  ).resolves.toMatchObject({ key: 'legacy' });
});
