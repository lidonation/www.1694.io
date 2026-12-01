import { BadRequestException } from '@nestjs/common';
import * as Cardano from '@emurgo/cardano-serialization-lib-nodejs';
import { bech32 } from 'bech32';
import * as blake from 'blakejs';
import { verifySignature } from 'src/utils/cardano-utils';
import { ClaimProof } from './claim.contract';

// Request bodies are untyped JSON: reject non-strings before RegExp.test coerces them.
function isHex(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]+$/i.test(value);
}

export function canonicalClaimDrep(value: string): string {
  try {
    const { prefix, words } = bech32.decode(value, 1000);
    let bytes = Buffer.from(bech32.fromWords(words));
    if (bytes.length === 29 && bytes[0] === 0x22) bytes = bytes.subarray(1);
    if (prefix !== 'drep' || bytes.length !== 28) throw new Error();
    return bech32.encode('drep', bech32.toWords(bytes));
  } catch {
    throw new BadRequestException('A key-based DRep ID is required');
  }
}

export function claimAuxiliaryData(nonce: string): Cardano.AuxiliaryData {
  const metadata = Cardano.GeneralTransactionMetadata.new();
  metadata.insert(
    Cardano.BigNum.from_str('1694'),
    Cardano.TransactionMetadatum.new_text(nonce),
  );
  const auxiliary = Cardano.AuxiliaryData.new();
  auxiliary.set_metadata(metadata);
  return auxiliary;
}

export async function checkClaimProof(
  proof: ClaimProof,
  drepId: string,
  nonce: string,
): Promise<void> {
  try {
    const canonical = canonicalClaimDrep(drepId);
    if (
      !proof ||
      !isHex(proof.key) ||
      !isHex(proof.signature) ||
      proof.key.length > 1024 ||
      proof.signature.length > 16384
    )
      throw new Error();
    if (proof.kind === 'message') {
      const result = await verifySignature({
        address: canonical,
        signatures: { vkey: proof.key, signature: proof.signature },
      });
      if (
        !result.payloadResultMatch ||
        !result.publicKeyMatch ||
        result.payloadDataHex !==
          Buffer.from(`1694.io claim:${nonce}`).toString('hex')
      )
        throw new Error();
      return;
    }
    if (
      proof.kind !== 'transaction' ||
      !isHex(proof.body) ||
      proof.body.length > 32768 ||
      proof.body.length % 2
    )
      throw new Error();
    const body = Cardano.TransactionBody.from_hex(proof.body);
    const key = Cardano.PublicKey.from_hex(proof.key);
    const keyDrep = bech32.encode(
      'drep',
      bech32.toWords(key.hash().to_bytes()),
    );
    if (
      keyDrep !== canonical ||
      body.ttl_bignum()?.to_str() !== '1' ||
      body.auxiliary_data_hash()?.to_hex() !==
        Cardano.hash_auxiliary_data(claimAuxiliaryData(nonce)).to_hex() ||
      !key.verify(
        blake.blake2b(Buffer.from(proof.body, 'hex'), undefined, 32),
        Cardano.Ed25519Signature.from_hex(proof.signature),
      )
    )
      throw new Error();
  } catch {
    throw new BadRequestException(
      'The signature does not match the DRep claim',
    );
  }
}
