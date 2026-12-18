import { bech32 } from 'bech32';

/** Resolve only valid DRep credentials; never turn a display label into an identity. */
export function handleDRepId(id: string): string | null {
  try {
    const decoded = bech32.decode(id, 200);
    if (decoded.prefix !== 'drep' && decoded.prefix !== 'drep_script')
      return null;
    const bytes = bech32.fromWords(decoded.words);
    if (bytes.length === 29) {
      if (decoded.prefix !== 'drep' || ![0x22, 0x23].includes(bytes[0]))
        return null;
      return bech32.encode('drep', bech32.toWords(bytes), 200);
    }
    if (bytes.length !== 28) return null;
    const header = decoded.prefix === 'drep_script' ? 0x23 : 0x22;
    return bech32.encode('drep', bech32.toWords([header, ...bytes]), 200);
  } catch {
    return null;
  }
}
