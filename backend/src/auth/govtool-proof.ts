import {
  Address,
  Ed25519Signature,
  PublicKey,
  RewardAddress,
} from '@emurgo/cardano-serialization-lib-nodejs';
import { bech32 } from 'bech32';
import * as cbor from 'cbor';
import { canonicalClaimDrep } from 'src/drep/claim-proof';

const decode = (hex: string): unknown => {
  const values: unknown[] = cbor.decodeAllSync(Buffer.from(hex, 'hex'), {
    preferMap: true,
    preventDuplicateKeys: true,
    max_depth: 12,
  });
  if (values.length !== 1) throw new Error('Invalid COSE');
  return values[0];
};

/**
 * Verify a CIP-30 signData result: an Ed25519 COSE_Key whose hash is `keyHash`
 * and an unhashed COSE_Sign1 over `message` whose protected header names one of
 * `addresses`.
 */
export async function verifyCoseSign1(input: {
  key: string;
  signature: string;
  message: string;
  keyHash: string | undefined;
  addresses: readonly Buffer[];
}) {
  const key = decode(input.key);
  const cose = decode(input.signature);
  if (
    !(key instanceof Map) ||
    key.get(1) !== 1 ||
    key.get(3) !== -8 ||
    key.get(-1) !== 6
  )
    throw new Error('Invalid key');
  const bytes: unknown = key.get(-2);
  if (!Buffer.isBuffer(bytes) || bytes.length !== 32)
    throw new Error('Invalid key');
  const publicKey = PublicKey.from_bytes(bytes);
  if (input.keyHash !== publicKey.hash().to_hex()) throw new Error('Wrong key');
  if (!Array.isArray(cose) || cose.length !== 4)
    throw new Error('Invalid signature');
  const [headerBytes, unprotected, payload, signature] = cose as unknown[];
  if (
    !Buffer.isBuffer(headerBytes) ||
    !Buffer.isBuffer(payload) ||
    !Buffer.isBuffer(signature) ||
    signature.length !== 64 ||
    !(unprotected instanceof Map) ||
    unprotected.get('hashed') === true ||
    !payload.equals(Buffer.from(input.message))
  )
    throw new Error('Invalid signature');
  const header = decode(headerBytes.toString('hex'));
  if (!(header instanceof Map) || header.get(1) !== -8)
    throw new Error('Invalid header');
  const address: unknown = header.get('address');
  if (
    !Buffer.isBuffer(address) ||
    !input.addresses.some((candidate) => address.equals(candidate))
  )
    throw new Error('Wrong address');
  const signedBytes = await cbor.encodeAsync([
    'Signature1',
    headerBytes,
    Buffer.alloc(0),
    payload,
  ]);
  if (!publicKey.verify(signedBytes, Ed25519Signature.from_bytes(signature)))
    throw new Error('Invalid signature');
}

export async function verifyGovtoolProof(input: {
  identifier: string;
  key: string;
  signature: string;
  message: string;
  networkId?: number;
}) {
  const isDrep = input.identifier.startsWith('drep');
  const identifierBytes = isDrep
    ? Buffer.from(
        bech32.fromWords(
          bech32.decode(canonicalClaimDrep(input.identifier)).words,
        ),
      )
    : Buffer.from(Address.from_bech32(input.identifier).to_bytes());
  const keyHash = isDrep
    ? identifierBytes.toString('hex')
    : RewardAddress.from_address(Address.from_bech32(input.identifier))
        ?.payment_cred()
        .to_keyhash()
        ?.to_hex();
  const addresses = [identifierBytes];
  if (isDrep) {
    addresses.push(Buffer.concat([Buffer.from([0x22]), identifierBytes]));
    if (input.networkId !== undefined)
      addresses.push(
        Buffer.concat([Buffer.from([0x60 | input.networkId]), identifierBytes]),
      );
  }
  await verifyCoseSign1({ ...input, keyHash, addresses });
}
