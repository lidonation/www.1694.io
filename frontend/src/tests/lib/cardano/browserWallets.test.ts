import { afterEach, expect, test } from 'vitest';
import { browserWallets } from '@/lib/cardano/browserWallets';
import type { CardanoBrowserWallet } from '@/models/wallet';

const extension = (name: string) =>
  ({
    name,
    enable: () => Promise.resolve(),
  }) as unknown as CardanoBrowserWallet;

afterEach(() => {
  window.cardano = {};
});

test('lists only named CIP-30 extensions that can be enabled', () => {
  window.cardano = {
    eternl: extension('Eternl'),
    nameless: extension(''),
    broken: { name: 'Broken' } as unknown as CardanoBrowserWallet,
    lace: extension('Lace'),
  };
  expect(browserWallets().map(([id]) => id)).toEqual(['eternl', 'lace']);
});

test('lists nothing when no extension is installed', () => {
  window.cardano = undefined as unknown as typeof window.cardano;
  expect(browserWallets()).toEqual([]);
});
