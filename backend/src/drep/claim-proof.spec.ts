import * as Cardano from '@emurgo/cardano-serialization-lib-nodejs';
import { bech32 } from 'bech32';
import * as blake from 'blakejs';
import * as cbor from 'cbor';
import {
  claimAuxiliaryData,
  canonicalClaimDrep,
  checkClaimProof,
} from './claim-proof';
import { ClaimProof } from './claim.contract';

const privateKey = Cardano.PrivateKey.from_normal_bytes(Buffer.alloc(32, 7));
const publicKey = privateKey.to_public();
const drep = bech32.encode('drep', bech32.toWords(publicKey.hash().to_bytes()));
const nonce = 'a'.repeat(64);
function signedBody(aux = claimAuxiliaryData(nonce), ttl = '1'): ClaimProof {
  const body = Cardano.TransactionBody.new_tx_body(
    Cardano.TransactionInputs.new(),
    Cardano.TransactionOutputs.new(),
    Cardano.BigNum.from_str('0'),
  );
  body.set_ttl(Cardano.BigNum.from_str(ttl));
  body.set_auxiliary_data_hash(Cardano.hash_auxiliary_data(aux));
  return {
    challengeId: 'test',
    kind: 'transaction',
    body: body.to_hex(),
    key: publicKey.to_hex(),
    signature: privateKey
      .sign(blake.blake2b(body.to_bytes(), undefined, 32))
      .to_hex(),
  };
}
function signedMessage(message: string): ClaimProof {
  const header = cbor.encode(
    new Map<unknown, unknown>([
      [1, -8],
      ['address', Buffer.from(publicKey.hash().to_bytes())],
    ]),
  );
  const payload = Buffer.from(message);
  return {
    challengeId: 'test',
    kind: 'message',
    key: cbor
      .encode(
        new Map<number, unknown>([
          [1, 1],
          [3, -8],
          [-1, 6],
          [-2, Buffer.from(publicKey.as_bytes())],
        ]),
      )
      .toString('hex'),
    signature: cbor
      .encode([
        header,
        new Map(),
        payload,
        Buffer.from(
          privateKey
            .sign(cbor.encode(['Signature1', header, Buffer.alloc(0), payload]))
            .to_bytes(),
        ),
      ])
      .toString('hex'),
  };
}
describe('Claim proof', () => {
  it('accepts the DRep signature over the challenged expired body', async () => {
    await expect(
      checkClaimProof(signedBody(), drep, nonce),
    ).resolves.toBeUndefined();
  });
  it.each([
    'random signature',
    'different body',
    'different challenge',
    'live ttl',
    'missing ttl',
    'wrong key',
    'malformed body',
    'non-string key',
    'non-string body',
  ])('rejects %s', async (variant) => {
    const proof = signedBody();
    if (variant === 'random signature') proof.signature = '00'.repeat(64);
    if (variant === 'different body')
      proof.body = signedBody(claimAuxiliaryData('b'.repeat(64))).body;
    if (variant === 'different challenge')
      Object.assign(proof, signedBody(claimAuxiliaryData('b'.repeat(64))));
    if (variant === 'live ttl')
      Object.assign(proof, signedBody(claimAuxiliaryData(nonce), '9999999999'));
    if (variant === 'missing ttl') {
      const body = Cardano.TransactionBody.from_hex(proof.body);
      body.remove_ttl();
      proof.body = body.to_hex();
      proof.signature = privateKey
        .sign(blake.blake2b(body.to_bytes(), undefined, 32))
        .to_hex();
    }
    if (variant === 'wrong key')
      proof.key = Cardano.PrivateKey.generate_ed25519().to_public().to_hex();
    if (variant === 'malformed body') proof.body = 'xx';
    if (variant === 'non-string key')
      (proof as unknown as { key: unknown }).key = [proof.key];
    if (variant === 'non-string body')
      (proof as unknown as { body: unknown }).body = [proof.body];
    await expect(checkClaimProof(proof, drep, nonce)).rejects.toThrow();
  });
  it('accepts a fresh CIP30 message and rejects a static message', async () => {
    await expect(
      checkClaimProof(signedMessage(`1694.io claim:${nonce}`), drep, nonce),
    ).resolves.toBeUndefined();
    await expect(
      checkClaimProof(signedMessage('Verify DRep'), drep, nonce),
    ).rejects.toThrow();
  });
  it('canonicalizes CIP129 key IDs and refuses scripts and automatic IDs', () => {
    expect(
      canonicalClaimDrep(
        bech32.encode(
          'drep',
          bech32.toWords(
            Buffer.concat([
              Buffer.from([0x22]),
              Buffer.from(publicKey.hash().to_bytes()),
            ]),
          ),
        ),
      ),
    ).toBe(drep);
    for (const id of [
      'abstain',
      bech32.encode('drep_script', bech32.toWords(publicKey.hash().to_bytes())),
    ])
      expect(() => canonicalClaimDrep(id)).toThrow();
  });
});
