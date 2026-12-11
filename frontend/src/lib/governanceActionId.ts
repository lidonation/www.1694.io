import { bech32 } from 'bech32';

export function canonicalGovernanceActionId(input: string): string | null {
  try {
    let bytes: number[];
    if (/^[a-f\d]{64}(#\d{1,5})?$/i.test(input)) {
      const [hash, index = '0'] = input.split('#');
      const n = Number(index);
      if (n > 65535) return null;
      bytes = [
        ...Array.from({ length: 32 }, (_, i) =>
          Number.parseInt(hash.slice(i * 2, i * 2 + 2), 16),
        ),
        ...(n <= 255 ? [n] : [n >> 8, n & 255]),
      ];
    } else {
      const decoded = bech32.decode(input, 128);
      if (decoded.prefix !== 'gov_action') return null;
      bytes = bech32.fromWords(decoded.words);
      if (bytes.length !== 33 && (bytes.length !== 34 || bytes[32] === 0))
        return null;
    }
    return bech32.encode('gov_action', bech32.toWords(bytes), 128);
  } catch {
    return null;
  }
}

/** A gov_action id (or `<tx hash>#<index>`) as `<tx hash>#<index>`, or null when it is not one. */
export function governanceActionRef(input: string): string | null {
  const id = canonicalGovernanceActionId(input);
  if (!id) return null;
  const bytes = bech32.fromWords(bech32.decode(id, 128).words);
  const hash = bytes
    .slice(0, 32)
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
  return `${hash}#${bytes.slice(32).reduce((index, byte) => index * 256 + byte, 0)}`;
}
