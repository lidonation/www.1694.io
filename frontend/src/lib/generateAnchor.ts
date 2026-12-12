import type { Anchor } from '@meshsdk/common';

/** Conway limit for anchor URLs (`url = text .size (0..128)`). */
export const MAX_ANCHOR_URL_BYTES = 128;
const ANCHOR_DATA_HASH_HEX = /^[0-9a-fA-F]{64}$/;

/**
 * Anchor (metadata URL + Blake2b-256 hash of its content) for DRep update
 * certificates and votes, in Mesh's shape. Validates the same limits the
 * serialization library enforced so a bad anchor fails before signing.
 */
export const generateAnchor = (url: string, hash: string): Anchor => {
  if (new TextEncoder().encode(url).length > MAX_ANCHOR_URL_BYTES) {
    throw new Error(
      `Anchor URL must be at most ${MAX_ANCHOR_URL_BYTES} bytes long`,
    );
  }
  if (!ANCHOR_DATA_HASH_HEX.test(hash)) {
    throw new Error('Anchor data hash must be 32 bytes of hex');
  }
  return { anchorUrl: url, anchorDataHash: hash.toLowerCase() };
};
