import * as C from '@emurgo/cardano-serialization-lib-nodejs';
import { blake2bHex } from 'blakejs';
import { expect, test, vi } from 'vitest';
import { definitionMetadata, signDefinitions } from './definition-transaction';
import { presentation } from './definition-transaction';

const protocol = {
  min_fee_a: 44,
  min_fee_b: 155381,
  key_deposit: '2000000',
  pool_deposit: '500000000',
  coins_per_utxo_size: '4310',
  max_val_size: 5000,
  max_tx_size: 16384,
};

test('one signed transaction preserves definition indices and hashes the exact IPFS bytes', () => {
  vi.stubEnv('CARDANO_NETWORK', 'preview');
  const key = C.PrivateKey.generate_ed25519();
  const keyHash = key.to_public().hash();
  const address = C.EnterpriseAddress.new(
    0,
    C.Credential.from_keyhash(keyHash),
  ).to_address();
  const input = C.TransactionUnspentOutput.new(
    C.TransactionInput.new(C.TransactionHash.from_hex('ab'.repeat(32)), 1),
    C.TransactionOutput.new(address, C.Value.new(C.BigNum.from_str('5000000'))),
  );
  const refs = [0, 1, 2].map((i) => `${'a'.repeat(64)}#${i}`);
  const documents = refs.map((ref) => presentation(ref));
  const metadata = definitionMetadata(
    keyHash.to_hex(),
    documents.map((document, i) => ({
      document,
      endEpoch: i + 10,
      uri: `ipfs://${'x'.repeat(59)}${i}`,
    })),
  );
  const tx = C.FixedTransaction.from_hex(
    signDefinitions({ key, keyHash, address }, protocol, 400, metadata, [input])
      .cbor,
  );
  expect(tx.body().required_signers()?.to_js_value()).toEqual([
    keyHash.to_hex(),
  ]);
  expect(tx.body().outputs().get(0).address().to_hex()).toBe(address.to_hex());
  vi.unstubAllEnvs();
  expect(
    tx.auxiliary_data()?.metadata()?.get(C.BigNum.from_str('16940')),
  ).toBeDefined();
  expect(tx.body().auxiliary_data_hash().to_hex()).toBe(
    C.hash_auxiliary_data(tx.auxiliary_data()).to_hex(),
  );
  expect(tx.witness_set().vkeys()?.len()).toBe(1);
  const label = tx
    .auxiliary_data()
    ?.metadata()
    ?.get(C.BigNum.from_str('17'))
    ?.as_list();
  expect(label.get(0).as_int().as_i32()).toBe(0);
  const batch = label.get(1).as_list();
  expect(batch.len()).toBe(3);
  for (const [i, doc] of documents.entries()) {
    const definition = batch.get(i).as_map();
    const roles = definition.get_i32(4).as_list();
    expect(
      Array.from({ length: roles.len() }, (_, i) =>
        roles.get(i).as_int().as_i32(),
      ),
    ).toEqual([0, 1, 2, 3]);
    expect(definition.get_i32(5).as_int().as_i32()).toBe(i + 10);
    expect(
      definition.get_i32(8).as_list().get(0).as_list().get(0).as_text(),
    ).toHaveLength(64);
    expect(
      Buffer.from(definition.get_i32(8).as_list().get(1).as_bytes()).toString(
        'hex',
      ),
    ).toBe(blake2bHex(doc, undefined, 32));
    expect(
      definition.get_i32(7).as_list().get(0).as_list().get(3).as_int().as_i32(),
    ).toBe(1);
    expect(JSON.parse(doc.toString())).toMatchObject({
      governanceActionId: refs[i],
      questions: [{ options: ['Yes', 'No', 'Abstain'] }],
    });
  }
});
