import { expect, test, vi } from 'vitest';
import { assertTransactionWallet } from '@/lib/transactionReview';
import { addressHexToBech32 } from '@/lib/cardano/address';
const hex = 'e1' + '12'.repeat(28);
const stake = addressHexToBech32(hex);
function setup(reward = hex, network = 1) {
  const wallet = {
    getNetworkId: vi.fn(async () => network),
    getRewardAddresses: vi.fn(async () => [reward]),
  };
  const session = vi.fn(async () => stake);
  return { wallet, session };
}
test('accepts the signed-in reward address as CIP-30 hex or bech32', async () => {
  for (const reward of [hex, stake]) {
    const { wallet, session } = setup(reward);
    await expect(
      assertTransactionWallet(wallet, stake, session, 1),
    ).resolves.toBeUndefined();
  }
});
test.each(['account', 'network', 'session', 'missing'])(
  'fails closed for %s changes before signing',
  async (kind) => {
    const { wallet, session } = setup(
      kind === 'account' ? 'e1' + '13'.repeat(28) : hex,
      kind === 'network' ? 0 : 1,
    );
    if (kind === 'session') session.mockResolvedValue('different');
    if (kind === 'missing') wallet.getRewardAddresses.mockResolvedValue([]);
    await expect(
      assertTransactionWallet(wallet, stake, session, 1),
    ).rejects.toThrow();
  },
);
test('rechecks the live session after awaiting wallet APIs', async () => {
  const { wallet, session } = setup();
  session.mockResolvedValueOnce(stake).mockResolvedValueOnce('changed');
  await expect(
    assertTransactionWallet(wallet, stake, session, 1),
  ).rejects.toThrow('sessionChanged');
});
