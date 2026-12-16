import { ed25519, x25519 } from '@noble/curves/ed25519';
import { bech32 } from 'bech32';
import { decode, encode } from 'cbor2';
import { ed25519KeyHash } from '@/lib/cardano/address';
import type { CardanoApiWallet } from '@/models/wallet';
import type { GovernanceIdentity } from './governanceSession';
import { walletMessageSigner } from '@/auth/walletMessageSigner';

export type NoteKeyVersion = 1 | 2;
export type NoteKeyNetwork = 'preview' | 'preprod' | 'mainnet';

export interface NoteKey {
  readonly publicKey: string;
  readonly version: NoteKeyVersion;
  sharedSecret(peerPublicKey: string): Uint8Array;
}

const encoder = new TextEncoder();
const hkdfSalt = encoder.encode('1694.io note key / HKDF-SHA256');
const isBytes = (value: unknown): value is Uint8Array =>
  value instanceof Uint8Array;
const equal = (a: Uint8Array, b: Uint8Array) =>
  a.length === b.length && a.every((byte, i) => byte === b[i]);
const hex = (bytes: Uint8Array) => Buffer.from(bytes).toString('hex');
const refuse = (code: string): never => {
  throw new Error(`note_key_${code}`);
};

export function noteKeyMessage(
  network: NoteKeyNetwork,
  identity: GovernanceIdentity,
  version: NoteKeyVersion,
) {
  return [
    `1694.io note key, version ${version}`,
    `Network: ${network}`,
    `${identity.role === 'drep' ? 'DRep' : 'Stake'}: ${identity.credential}`,
    'Sign this only on 1694.io.',
  ].join('\n');
}

function binding(network: NoteKeyNetwork, identity: GovernanceIdentity) {
  const networkId = network === 'mainnet' ? 1 : 0;
  let decoded: ReturnType<typeof bech32.decode>;
  try {
    decoded = bech32.decode(identity.credential);
  } catch {
    return refuse('invalid_credential');
  }
  const { prefix, words } = decoded;
  const address = Buffer.from(bech32.fromWords(words));
  const isDrep = identity.role === 'drep';
  if (
    identity.credential !== bech32.encode(prefix, words) ||
    (isDrep
      ? prefix !== 'drep' || address.length !== 28
      : prefix !== (networkId === 1 ? 'stake' : 'stake_test') ||
        address.length !== 29 ||
        address[0] !== (0xe0 | networkId))
  )
    return refuse('invalid_credential');
  return { isDrep, address, networkId };
}

/** Delegators have one key version; only DReps rotate to version 2. */
function assertVersion(
  target: ReturnType<typeof binding>,
  version: NoteKeyVersion,
) {
  if (version !== 1 && (version !== 2 || !target.isDrep))
    refuse('invalid_version');
}

function singleCbor(value: unknown): unknown {
  if (
    typeof value !== 'string' ||
    value.length > 4096 ||
    !/^(?:[\da-f]{2})+$/i.test(value)
  )
    return refuse('unsupported');
  return decode(Uint8Array.from(Buffer.from(value, 'hex')), {
    preferMap: true,
    maxDepth: 8,
    rejectDuplicateKeys: true,
  });
}

function verifiedSignature(
  result: unknown,
  message: Uint8Array,
  target: ReturnType<typeof binding>,
) {
  if (
    !result ||
    typeof result !== 'object' ||
    !('key' in result) ||
    !('signature' in result)
  )
    return refuse('unsupported');
  const key = singleCbor(result.key);
  const cose = singleCbor(result.signature);
  if (
    !(key instanceof Map) ||
    key.get(1) !== 1 ||
    key.get(3) !== -8 ||
    key.get(-1) !== 6 ||
    !Array.isArray(cose) ||
    cose.length !== 4
  )
    return refuse('unsupported');
  const publicKey: unknown = key.get(-2);
  const [protectedBytes, unprotected, payload, signature] = cose as unknown[];
  if (
    !isBytes(publicKey) ||
    publicKey.length !== 32 ||
    !isBytes(protectedBytes) ||
    !(unprotected instanceof Map) ||
    unprotected.get('hashed') === true ||
    !isBytes(payload) ||
    !equal(payload, message) ||
    !isBytes(signature) ||
    signature.length !== 64
  )
    return refuse('unsupported');
  const hash = Buffer.from(ed25519KeyHash(hex(publicKey)), 'hex');
  if (!equal(hash, target.isDrep ? target.address : target.address.subarray(1)))
    return refuse('unsupported');
  const header = singleCbor(hex(protectedBytes));
  if (!(header instanceof Map) || header.get(1) !== -8)
    return refuse('unsupported');
  const address: unknown = header.get('address');
  if (
    !isBytes(address) ||
    !(
      equal(address, target.address) ||
      (target.isDrep &&
        (equal(address, Buffer.concat([Buffer.from([0x22]), hash])) ||
          equal(
            address,
            Buffer.concat([Buffer.from([0x60 | target.networkId]), hash]),
          )))
    )
  )
    return refuse('unsupported');
  if (
    !ed25519.verify(
      signature,
      encode(['Signature1', protectedBytes, new Uint8Array(), payload]),
      publicKey,
      { zip215: false },
    )
  )
    return refuse('unsupported');
  return Uint8Array.from(signature);
}

async function assertWallet(
  wallet: CardanoApiWallet,
  target: ReturnType<typeof binding>,
) {
  if ((await wallet.getNetworkId()) !== target.networkId)
    return refuse('account_changed');
  if (target.isDrep) {
    const pubKey = await wallet.cip95?.getPubDRepKey();
    if (!pubKey || !/^[a-f0-9]{64}$/i.test(pubKey))
      return refuse('account_changed');
    if (ed25519KeyHash(pubKey) !== hex(target.address))
      return refuse('account_changed');
  } else {
    const [address] = await wallet.getRewardAddresses();
    if (address?.toLowerCase() !== hex(target.address))
      return refuse('account_changed');
  }
}

async function sign(
  wallet: CardanoApiWallet,
  target: ReturnType<typeof binding>,
  message: Uint8Array,
) {
  // Signature bytes derive the encryption key. Preserve the existing method
  // because wallets can vary their COSE encoding across the two endpoints.
  const signData = walletMessageSigner(
    wallet,
    target.isDrep ? 'require-cip95' : 'legacy-cip30',
  );
  if (!signData) return refuse('unsupported');
  let result: unknown;
  try {
    result = await signData(hex(target.address), hex(message));
  } catch (error) {
    const code =
      error && typeof error === 'object' && 'code' in error ? error.code : null;
    if (code === -4) return refuse('account_changed');
    return refuse(code === 3 || code === -3 ? 'declined' : 'unsupported');
  }
  try {
    return verifiedSignature(result, message, target);
  } catch {
    return refuse('unsupported');
  }
}

/** Run against each wallet/bridge before allowing that configuration to unlock notes. */
export async function checkNoteKeyDeterminism(
  wallet: CardanoApiWallet,
  network: NoteKeyNetwork,
  identity: GovernanceIdentity,
  version: NoteKeyVersion,
) {
  const target = binding(network, identity);
  assertVersion(target, version);
  const message = encoder.encode(noteKeyMessage(network, identity, version));
  await assertWallet(wallet, target);
  const first = await sign(wallet, target, message);
  try {
    await assertWallet(wallet, target);
    const second = await sign(wallet, target, message);
    try {
      await assertWallet(wallet, target);
      if (!first.every((byte, i) => byte === second[i]))
        return refuse('nondeterministic');
    } finally {
      second.fill(0);
    }
  } finally {
    first.fill(0);
  }
}

/** One owner per connected governance session. Dispose on sign-out or wallet change. */
export function createNoteKeySession(
  wallet: CardanoApiWallet,
  network: NoteKeyNetwork,
  identity: GovernanceIdentity,
) {
  const owner = { ...identity };
  const target = binding(network, owner);
  const cache = new Map<NoteKeyVersion, { key: NoteKey; scalar: Uint8Array }>();
  const pending = new Map<NoteKeyVersion, Promise<NoteKey>>();
  let ended = false;
  function clear() {
    ended = true;
    for (const { scalar } of cache.values()) scalar.fill(0);
    cache.clear();
    pending.clear();
  }
  async function check() {
    if (ended) return refuse('session_ended');
    try {
      await assertWallet(wallet, target);
    } catch {
      clear();
      return refuse('account_changed');
    }
    if (ended) return refuse('session_ended');
  }
  async function derive(version: NoteKeyVersion) {
    const message = encoder.encode(noteKeyMessage(network, owner, version));
    const signature = await sign(wallet, target, message);
    let scalar: Uint8Array | undefined;
    try {
      await check();
      const material = await crypto.subtle.importKey(
        'raw',
        signature as Uint8Array<ArrayBuffer>,
        'HKDF',
        false,
        ['deriveBits'],
      );
      scalar = new Uint8Array(
        await crypto.subtle.deriveBits(
          { name: 'HKDF', hash: 'SHA-256', salt: hkdfSalt, info: message },
          material,
          256,
        ),
      );
      await check();
      const secret = scalar;
      const key: NoteKey = Object.freeze({
        version,
        publicKey: hex(x25519.getPublicKey(secret)),
        sharedSecret(peerPublicKey: string) {
          if (ended) return refuse('session_ended');
          if (!/^[a-f0-9]{64}$/.test(peerPublicKey))
            return refuse('invalid_public_key');
          return x25519.getSharedSecret(
            secret,
            Buffer.from(peerPublicKey, 'hex'),
          );
        },
      });
      cache.set(version, { key, scalar: secret });
      scalar = undefined;
      return key;
    } finally {
      signature.fill(0);
      scalar?.fill(0);
    }
  }
  return {
    async unlock(version: NoteKeyVersion): Promise<NoteKey> {
      assertVersion(target, version);
      await check();
      const cached = cache.get(version);
      if (cached) return cached.key;
      const existing = pending.get(version);
      if (existing) return existing;
      if (pending.size) return refuse('wallet_busy');
      const work = derive(version).finally(() => pending.delete(version));
      pending.set(version, work);
      return work;
    },
    clear,
  };
}
