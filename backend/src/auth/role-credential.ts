import { bech32 } from 'bech32';

export interface RoleKey {
  /** Blake2b-224 hash of the role's key or script, hex. */
  hash: string;
  script: boolean;
}

function decode(credential: string, prefixes: readonly string[]) {
  try {
    const { prefix, words } = bech32.decode(credential, 128);
    if (credential !== credential.toLowerCase() || !prefixes.includes(prefix))
      return null;
    return { prefix, bytes: Buffer.from(bech32.fromWords(words)) };
  } catch {
    return null;
  }
}

/** A pool id (`pool1…`) is the hash of the pool's cold key. */
export function poolKey(credential: string): RoleKey | null {
  const decoded = decode(credential, ['pool']);
  return decoded?.bytes.length === 28
    ? { hash: decoded.bytes.toString('hex'), script: false }
    : null;
}

/**
 * A committee hot credential in its CIP-129 form (`cc_hot1` with a 0x02 key or
 * 0x03 script header) or its CIP-105 form (`cc_hot1` / `cc_hot_script1` over
 * the bare hash), the form Cardano Signer prints.
 */
export function committeeHotKey(credential: string): RoleKey | null {
  const decoded = decode(credential, ['cc_hot', 'cc_hot_script']);
  if (!decoded) return null;
  const { prefix, bytes } = decoded;
  if (bytes.length === 28)
    return { hash: bytes.toString('hex'), script: prefix === 'cc_hot_script' };
  if (
    prefix === 'cc_hot' &&
    bytes.length === 29 &&
    [0x02, 0x03].includes(bytes[0])
  )
    return {
      hash: bytes.subarray(1).toString('hex'),
      script: bytes[0] === 0x03,
    };
  return null;
}
