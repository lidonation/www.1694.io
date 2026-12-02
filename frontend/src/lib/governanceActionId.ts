import { bech32 } from 'bech32';

export function canonicalGovernanceActionId(input: string): string | null {
  try {
    let bytes: number[];
    if (/^[a-f\d]{64}(#\d{1,3})?$/i.test(input)) {
      const [hash, index = '0'] = input.split('#');
      if (Number(index) > 255) return null;
      bytes = [
        ...Array.from({ length: 32 }, (_, i) =>
          Number.parseInt(hash.slice(i * 2, i * 2 + 2), 16),
        ),
        Number(index),
      ];
    } else {
      const decoded = bech32.decode(input, 128);
      if (decoded.prefix !== 'gov_action') return null;
      bytes = bech32.fromWords(decoded.words);
      if (bytes.length !== 33) return null;
    }
    return bech32.encode('gov_action', bech32.toWords(bytes), 128);
  } catch {
    return null;
  }
}
