/**
 * Address, credential and key-hash helpers. These replace the `Address`,
 * `RewardAddress`, `Credential`, `PublicKey` and `Ed25519KeyHash` classes the
 * frontend used to take from `@emurgo/cardano-serialization-lib-asmjs`, and
 * return plain strings so callers never hold library objects.
 *
 * They follow the CIP-19 address layout with the small `bech32` and `blakejs`
 * packages instead of Mesh's Cardano core, because they run while pages
 * render; the core (several MB) is loaded only when a transaction is built.
 * Parity with the CSL output is pinned by `tests/lib/cardano/meshParity.test`.
 */
import { blake2bHex } from 'blakejs';
import { bech32 } from 'bech32';

const HEX = /^(?:[0-9a-fA-F]{2})+$/;
const ED25519_PUBLIC_KEY_HEX = /^[0-9a-fA-F]{64}$/;
const KEY_HASH_HEX = /^[0-9a-fA-F]{56}$/;
/** Bech32's 90-character default is too short for base/pointer addresses. */
const BECH32_LIMIT = 1023;
const HASH_BYTES = 28;
const MAINNET = 1;

enum AddressKind {
  Base,
  Pointer,
  Enterprise,
  Byron,
  Reward,
}

const kindOf = (header: number): AddressKind => {
  const type = header >> 4;
  if (type <= 3) return AddressKind.Base;
  if (type <= 5) return AddressKind.Pointer;
  if (type <= 7) return AddressKind.Enterprise;
  if (type === 8) return AddressKind.Byron;
  if (type === 14 || type === 15) return AddressKind.Reward;
  throw new Error(`Unsupported address header type ${type}`);
};

/** Checks the byte length each CIP-19 address kind requires. */
const assertWellFormed = (bytes: Buffer): AddressKind => {
  if (!bytes.length) throw new Error('Empty address');
  const kind = kindOf(bytes[0]);
  const length = bytes.length;
  const valid =
    (kind === AddressKind.Base && length === 1 + 2 * HASH_BYTES) ||
    ((kind === AddressKind.Enterprise || kind === AddressKind.Reward) &&
      length === 1 + HASH_BYTES) ||
    // credential + three variable-length naturals (slot, tx index, cert index)
    (kind === AddressKind.Pointer && length >= 1 + HASH_BYTES + 3) ||
    // CBOR-wrapped legacy address: array(2) [tag 24 bytes, crc32]
    (kind === AddressKind.Byron && bytes[0] === 0x82 && length > 2);
  if (!valid) {
    throw new Error(`Malformed address (${length} bytes)`);
  }
  return kind;
};

const bech32Prefix = (header: number, kind: AddressKind): string => {
  const mainnet = (header & 0x0f) === MAINNET;
  if (kind === AddressKind.Reward) return mainnet ? 'stake' : 'stake_test';
  // As in the serialization library, legacy (Byron) bytes use `addr`.
  if (kind === AddressKind.Byron) return 'addr';
  return mainnet ? 'addr' : 'addr_test';
};

/** Raw address bytes (hex) to bech32, e.g. `e0…` → `stake_test1…`. */
export const addressHexToBech32 = (addressHex: string): string => {
  if (!HEX.test(addressHex ?? '')) throw new Error('Address must be hex');
  const bytes = Buffer.from(addressHex, 'hex');
  const kind = assertWellFormed(bytes);
  return bech32.encode(
    bech32Prefix(bytes[0], kind),
    bech32.toWords(bytes),
    BECH32_LIMIT,
  );
};

const decodeAddress = (addressBech32: string) => {
  const { words } = bech32.decode(addressBech32, BECH32_LIMIT);
  const bytes = Buffer.from(bech32.fromWords(words));
  // Like the serialization library, the prefix is not checked against the
  // header; the bytes decide.
  return { bytes, kind: assertWellFormed(bytes) };
};

/** Bech32 address to its raw bytes as hex, e.g. `addr_test1…` → `00…`. */
export const addressBech32ToHex = (addressBech32: string): string =>
  decodeAddress(addressBech32).bytes.toString('hex');

/** Network id (0 testnet, 1 mainnet) of a bech32 reward (stake) address. */
export const networkIdFromRewardAddress = (rewardBech32: string): number => {
  const { bytes, kind } = decodeAddress(rewardBech32);
  if (kind !== AddressKind.Reward) {
    throw new Error(`Not a reward address: ${rewardBech32}`);
  }
  return bytes[0] & 0x0f;
};

/** True for a hex reward (stake) address. */
export const isRewardAddressHex = (addressHex: string): boolean => {
  try {
    if (!HEX.test(addressHex ?? '')) return false;
    return (
      assertWellFormed(Buffer.from(addressHex, 'hex')) === AddressKind.Reward
    );
  } catch {
    return false;
  }
};

/** Blake2b-224 hash of an Ed25519 public key (the key's credential hash). */
export const ed25519KeyHash = (publicKeyHex: string): string => {
  if (!ED25519_PUBLIC_KEY_HEX.test(publicKeyHex ?? '')) {
    throw new Error('Ed25519 public key must be 32 bytes of hex');
  }
  // A plain Uint8Array: blakejs rejects a Buffer from another realm (jsdom).
  return blake2bHex(
    new Uint8Array(Buffer.from(publicKeyHex, 'hex')),
    undefined,
    HASH_BYTES,
  );
};

/**
 * Validates a key hash the way CSL's `Ed25519KeyHash.from_hex` did and returns
 * it lower-cased.
 */
export const toKeyHashHex = (keyHashHex: string): string => {
  if (!KEY_HASH_HEX.test(keyHashHex ?? '')) {
    throw new Error('Key hash must be 28 bytes of hex');
  }
  return keyHashHex.toLowerCase();
};

/** Reward address for a key-hash stake credential (header `e0`/`e1`). */
export const rewardAddressFromKeyHash = (
  networkId: number,
  keyHashHex: string,
): { hex: string; bech32: string; networkId: number } => {
  if (networkId !== 0 && networkId !== 1) {
    throw new Error(`Unsupported network id ${networkId}`);
  }
  const hex = `e${networkId}${toKeyHashHex(keyHashHex)}`;
  return { hex, bech32: addressHexToBech32(hex), networkId };
};

/** Reward address controlled by a stake public key (login-file flow). */
export const rewardAddressFromStakePublicKey = (
  networkId: number,
  stakePublicKeyHex: string,
) => rewardAddressFromKeyHash(networkId, ed25519KeyHash(stakePublicKeyHex));

/** CIP-105 `drep1…` id for a DRep key hash. */
export const drepKeyHashToBech32 = (keyHashHex: string): string =>
  bech32.encode(
    'drep',
    bech32.toWords(Buffer.from(toKeyHashHex(keyHashHex), 'hex')),
  );

/** Key hash from a CIP-105 or CIP-129 DRep ID; script credentials are rejected. */
export function drepKeyHash(id: string): string | undefined {
  try {
    const { prefix, words } = bech32.decode(id);
    if (prefix !== 'drep') return undefined;
    const bytes = Buffer.from(bech32.fromWords(words));
    const hash =
      bytes.length === 29 && bytes[0] === 0x22 ? bytes.subarray(1) : bytes;
    return hash.length === 28 ? hash.toString('hex') : undefined;
  } catch {
    return undefined;
  }
}
