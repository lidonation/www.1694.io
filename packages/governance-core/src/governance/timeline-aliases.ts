import { bech32 } from 'bech32';

const KEY = 0x22;
const SCRIPT = 0x23;

/** Every encoding of one DRep credential (CIP-129 and CIP-105), derived without a lookup. */
export function drepIdAliases(voterId: string): string[] {
  let prefix: string;
  let bytes: number[];
  try {
    const decoded = bech32.decode(voterId, 128);
    prefix = decoded.prefix;
    bytes = bech32.fromWords(decoded.words);
  } catch {
    return [voterId];
  }
  let script: boolean;
  let hash: number[];
  if (
    prefix === 'drep' &&
    bytes.length === 29 &&
    [KEY, SCRIPT].includes(bytes[0])
  ) {
    script = bytes[0] === SCRIPT;
    hash = bytes.slice(1);
  } else if (
    (prefix === 'drep' || prefix === 'drep_script') &&
    bytes.length === 28
  ) {
    script = prefix === 'drep_script';
    hash = bytes;
  } else return [voterId];
  return [
    ...new Set([
      voterId,
      bech32.encode('drep', bech32.toWords([script ? SCRIPT : KEY, ...hash])),
      bech32.encode(script ? 'drep_script' : 'drep', bech32.toWords(hash)),
    ]),
  ];
}
