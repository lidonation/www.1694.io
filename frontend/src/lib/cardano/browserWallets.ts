import type { CardanoBrowserWallet } from '@/models/wallet';

/** Installed CIP-30 extensions by their `window.cardano` id; none during server rendering. */
export function browserWallets(): [string, CardanoBrowserWallet][] {
  if (typeof window === 'undefined') return [];
  return Object.entries(window.cardano ?? {}).filter(
    ([, extension]) =>
      typeof extension?.enable === 'function' && !!extension.name,
  );
}
