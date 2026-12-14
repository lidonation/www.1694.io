import { CIP179_CHUNK_BYTES } from './cip179-answers.contract';

export const QUICKNET_CHAIN =
  '52db9ba70e0cc0f6eaf7803dd07447a1f5477735fd3f661792ba94600c84e971';

// tlock-js 0.9.0 quicknet: one G2 recipient stanza (128 bytes, unpadded
// base64 wrapped at 64 columns) and a 32-byte header MAC.
// Both final sextets carry four bits; the two unused bits must be zero.
const stanza =
  /^[A-Za-z0-9+/]{64}\n[A-Za-z0-9+/]{64}\n[A-Za-z0-9+/]{42}[AEIMQUYcgkosw048]\n--- [A-Za-z0-9+/]{42}[AEIMQUYcgkosw048]\n$/;
const stanzaBytes = 222;
const ageChunkBytes = 64 * 1024;

/** Checks framing and size, not cryptographic validity (which is checked when opened). */
export function validSurveyCiphertext(
  bytes: Buffer,
  chain: string,
  round: number,
  padding: number,
): boolean {
  if (
    chain !== QUICKNET_CHAIN ||
    !Number.isSafeInteger(round) ||
    round <= 0 ||
    !Number.isSafeInteger(padding) ||
    padding <= 0 ||
    padding % CIP179_CHUNK_BYTES !== 0
  )
    return false;

  const prefix = Buffer.from(
    `age-encryption.org/v1\n-> tlock ${round} ${chain}\n`,
  );
  const headerBytes = prefix.length + stanzaBytes;
  const nonceBytes = 16;
  const tagBytes = 16;
  const length =
    headerBytes +
    nonceBytes +
    padding +
    Math.ceil(padding / ageChunkBytes) * tagBytes;
  return (
    bytes.length === length &&
    bytes.subarray(0, prefix.length).equals(prefix) &&
    stanza.test(bytes.toString('latin1', prefix.length, headerBytes))
  );
}
