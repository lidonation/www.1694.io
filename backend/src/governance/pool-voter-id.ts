import { bech32 } from 'bech32';

/** Blockfrost-compatible gateways can encode the same pool as bech32 or key hash. */
export function poolVoterId(voter: string): string | null {
  try {
    if (/^[a-f\d]{56}$/i.test(voter))
      return bech32.encode('pool', bech32.toWords(Buffer.from(voter, 'hex')));
    const decoded = bech32.decode(voter, 128);
    if (
      decoded.prefix !== 'pool' ||
      bech32.fromWords(decoded.words).length !== 28
    )
      return null;
    return bech32.encode('pool', decoded.words);
  } catch {
    return null;
  }
}
