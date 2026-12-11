import * as C from '@emurgo/cardano-serialization-lib-nodejs';
import { feeError } from '../../voting-center-fees/fees.contract';
import type { RoleVoteRefusal, RoleVoteSignature } from './role-vote.contract';

const refuse = (code: RoleVoteRefusal): never => feeError(code, 422);

/** `cardano-cli` 10+ writes `[vkey, signature]`; older releases tag it `[0, [vkey, signature]]`. */
function witnessBytes(input: string): Buffer {
  let cborHex = input.trim();
  if (cborHex.startsWith('{')) {
    let file: unknown;
    try {
      file = JSON.parse(cborHex);
    } catch {
      return refuse('witness_refused');
    }
    if (
      !file ||
      typeof file !== 'object' ||
      !('type' in file) ||
      !('cborHex' in file) ||
      typeof file.type !== 'string' ||
      !/^TxWitness \w+Era$/.test(file.type) ||
      typeof file.cborHex !== 'string'
    )
      return refuse('witness_refused');
    cborHex = file.cborHex;
  }
  if (!/^(?:[0-9a-f]{2})+$/i.test(cborHex)) return refuse('witness_refused');
  const bytes = Buffer.from(cborHex, 'hex');
  return bytes[0] === 0x82 && bytes[1] === 0x00 ? bytes.subarray(2) : bytes;
}

function readWitness(input: string): C.Vkeywitness {
  const bytes = witnessBytes(input);
  try {
    const witness = C.Vkeywitness.from_bytes(bytes);
    if (Buffer.from(witness.to_bytes()).equals(bytes)) return witness;
  } catch {
    // An unreadable file is refused below with the same reason as a malformed one.
  }
  return refuse('witness_refused');
}

function readSignature(publicKey: string, signature: string): C.Vkeywitness {
  let key: C.PublicKey;
  try {
    key = C.PublicKey.from_hex(publicKey);
  } catch {
    return refuse('signed_with_another_key');
  }
  return C.Vkeywitness.new(
    C.Vkey.new(key),
    C.Ed25519Signature.from_hex(signature),
  );
}

/**
 * Checks an offline signature against the kept body's hash and the role's
 * key hash before anything is stored. The key is checked first, so a
 * signature from another key is reported as such even over another hash.
 */
export function verifyOfflineSignature(
  tx: C.FixedTransaction,
  expectedKeyHash: string,
  input: RoleVoteSignature,
): C.Vkeywitness {
  const witness =
    input.method === 'cardano-signer'
      ? readSignature(input.publicKey, input.signature)
      : readWitness(input.witness);
  const key = witness.vkey().public_key();
  if (key.hash().to_hex() !== expectedKeyHash)
    return refuse('signed_with_another_key');
  if (!key.verify(tx.transaction_hash().to_bytes(), witness.signature()))
    return refuse(
      input.method === 'cardano-signer'
        ? 'signature_refused'
        : 'witness_refused',
    );
  return witness;
}
