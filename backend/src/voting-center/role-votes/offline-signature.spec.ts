import * as C from '@emurgo/cardano-serialization-lib-nodejs';
import { describe, expect, it } from 'vitest';
import fixture from './cardano-tools.fixture.json';
import { verifyOfflineSignature } from './offline-signature';

const tx = C.FixedTransaction.from_hex(fixture.tx.cborHex);
const key = fixture.keyHash;
const refused = (run: () => unknown, code: string) => {
  let caught: unknown;
  try {
    run();
  } catch (error) {
    caught = error;
  }
  expect(caught).toMatchObject({ response: { code } });
};

describe('Cardano Signer signatures', () => {
  const { signature, publicKey } = fixture.cardanoSigner;

  it('accepts the tool output for this hash from the role key', () => {
    const witness = verifyOfflineSignature(tx, key, {
      method: 'cardano-signer',
      signature,
      publicKey,
    });
    expect(witness.vkey().public_key().hash().to_hex()).toBe(key);
    expect(tx.transaction_hash().to_hex()).toBe(fixture.txHash);
  });

  it('refuses a signature from another key', () => {
    const other = C.PrivateKey.from_normal_bytes(Buffer.alloc(32, 9));
    refused(
      () =>
        verifyOfflineSignature(tx, key, {
          method: 'cardano-signer',
          signature: other.sign(tx.transaction_hash().to_bytes()).to_hex(),
          publicKey: Buffer.from(other.to_public().as_bytes()).toString('hex'),
        }),
      'signed_with_another_key',
    );
  });

  it('refuses the role key signing another hash, with its own reason', () => {
    const flipped = signature.replace(/^../, (b) =>
      (parseInt(b, 16) ^ 1).toString(16).padStart(2, '0'),
    );
    refused(
      () =>
        verifyOfflineSignature(tx, key, {
          method: 'cardano-signer',
          signature: flipped,
          publicKey,
        }),
      'signature_refused',
    );
  });

  it('refuses a public key that is not a key', () => {
    refused(
      () =>
        verifyOfflineSignature(tx, key, {
          method: 'cardano-signer',
          signature,
          publicKey: 'ff'.repeat(32),
        }),
      'signed_with_another_key',
    );
  });
});

describe('cardano-cli witness files', () => {
  const cli = (witness: string) =>
    verifyOfflineSignature(tx, key, { method: 'cardano-cli', witness });

  it('accepts the file cardano-cli wrote, its cborHex alone, and the tagged form older releases write', () => {
    const file = JSON.stringify(fixture.witness);
    for (const input of [
      file,
      fixture.witness.cborHex,
      `8200${fixture.witness.cborHex}`,
    ])
      expect(cli(input).vkey().public_key().hash().to_hex()).toBe(key);
  });

  it('refuses a witness from another key', () => {
    refused(
      () => cli(JSON.stringify(fixture.witnessFromAnotherKey)),
      'signed_with_another_key',
    );
  });

  it('refuses a witness for another transaction', () => {
    refused(
      () => cli(JSON.stringify(fixture.witnessForAnotherTransaction)),
      'witness_refused',
    );
  });

  it.each([
    ['not a witness', 'hello'],
    [
      'another envelope type',
      JSON.stringify({ ...fixture.witness, type: 'Tx ConwayEra' }),
    ],
    ['a bootstrap witness tag', `8201${fixture.witness.cborHex}`],
    ['trailing bytes', `${fixture.witness.cborHex}00`],
  ])('refuses %s', (_, input) => {
    refused(() => cli(input), 'witness_refused');
  });
});
