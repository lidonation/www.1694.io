import { bech32 } from 'bech32';

/**
 * Reward address as bech32. Wallets (CIP-30) report it as 29-byte hex
 * (header e0/e1 key, f0/f1 script); the index and providers use bech32.
 * Anything else is returned unchanged so callers keep their own validation.
 */
export function stakeAddressBech32(value: string | null | undefined) {
  if (!value) return null;
  const hex = value.trim();
  if (!/^[ef][01][0-9a-f]{56}$/i.test(hex)) return hex;
  const bytes = Buffer.from(hex, 'hex');
  const prefix = (bytes[0] & 0x0f) === 1 ? 'stake' : 'stake_test';
  return bech32.encode(prefix, bech32.toWords(bytes), 1000);
}
