import * as Cardano from '@emurgo/cardano-serialization-lib-nodejs';
import { bech32 } from 'bech32';
import * as blake from 'blakejs';
import * as cbor from 'cbor';
import { claimAuxiliaryData } from '../../src/drep/claim-proof';
import type { ClaimProof } from '../../src/drep/claim.contract';

/** Deterministic DRep key that signs claim proofs the way wallets do. */
export function claimSigner(seed = 7) {
  const privateKey = Cardano.PrivateKey.from_normal_bytes(
    Buffer.alloc(32, seed),
  );
  const publicKey = privateKey.to_public();
  const drep = bech32.encode(
    'drep',
    bech32.toWords(publicKey.hash().to_bytes()),
  );

  /** Hardware-wallet style: an expired transaction body carrying the challenge. */
  function signedBody(
    nonce: string,
    { challengeId = 'test', ttl = '1', aux = claimAuxiliaryData(nonce) } = {},
  ): ClaimProof {
    const body = Cardano.TransactionBody.new_tx_body(
      Cardano.TransactionInputs.new(),
      Cardano.TransactionOutputs.new(),
      Cardano.BigNum.from_str('0'),
    );
    body.set_ttl(Cardano.BigNum.from_str(ttl));
    body.set_auxiliary_data_hash(Cardano.hash_auxiliary_data(aux));
    return {
      challengeId,
      kind: 'transaction',
      body: body.to_hex(),
      key: publicKey.to_hex(),
      signature: privateKey
        .sign(blake.blake2b(body.to_bytes(), undefined, 32))
        .to_hex(),
    };
  }

  /** CIP-30 signData style COSE_Sign1 over `message`. */
  async function signedMessage(
    message: string,
    challengeId = 'test',
  ): Promise<ClaimProof> {
    const header = await cbor.encodeAsync(
      new Map<unknown, unknown>([
        [1, -8],
        ['address', Buffer.from(publicKey.hash().to_bytes())],
      ]),
    );
    const payload = Buffer.from(message);
    return {
      challengeId,
      kind: 'message',
      key: (
        await cbor.encodeAsync(
          new Map<number, unknown>([
            [1, 1],
            [3, -8],
            [-1, 6],
            [-2, Buffer.from(publicKey.as_bytes())],
          ]),
        )
      ).toString('hex'),
      signature: (
        await cbor.encodeAsync([
          header,
          new Map(),
          payload,
          Buffer.from(
            privateKey
              .sign(
                await cbor.encodeAsync([
                  'Signature1',
                  header,
                  Buffer.alloc(0),
                  payload,
                ]),
              )
              .to_bytes(),
          ),
        ])
      ).toString('hex'),
    };
  }

  return { privateKey, publicKey, drep, signedBody, signedMessage };
}
