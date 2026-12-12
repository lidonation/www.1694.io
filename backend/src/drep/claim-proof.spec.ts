import { describe, expect, it } from 'vitest';
import * as Cardano from '@emurgo/cardano-serialization-lib-nodejs';
import { bech32 } from 'bech32';
import * as blake from 'blakejs';
import { claimSigner } from '../../test/fixtures/claim-proof';
import {
  claimAuxiliaryData,
  canonicalClaimDrep,
  checkClaimProof,
} from './claim-proof';

const { privateKey, publicKey, drep, ...signer } = claimSigner();
const nonce = 'a'.repeat(64);
const signedBody = (aux = claimAuxiliaryData(nonce), ttl = '1') =>
  signer.signedBody(nonce, { aux, ttl });
const signedMessage = (message: string) => signer.signedMessage(message);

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
      checkClaimProof(
        await signedMessage(`1694.io claim:${nonce}`),
        drep,
        nonce,
      ),
    ).resolves.toBeUndefined();
    await expect(
      checkClaimProof(await signedMessage('Verify DRep'), drep, nonce),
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
