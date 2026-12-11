import * as C from '@emurgo/cardano-serialization-lib-nodejs';
import { expect, test } from 'vitest';
import {
  cip179ResponseMetadata,
  publicSignalNote,
  publicSignalNoteAnchor,
  stakeholderResponseMetadata,
} from './delegator-signal-metadata';
import { CIP179_LABEL as label } from '../action-surveys/cip179-metadata';
import { buildFeeTransaction } from '../voting-center-fees/fee-transaction';

const stakeKeyHash = C.Ed25519KeyHash.from_hex('ab'.repeat(28));
const signal = { txHash: 'cd'.repeat(32), index: 0, question: 1, option: 2 };

// Literal CBOR from CIP-179 v5: the outer [1, [responses]], numeric keys,
// survey reference and key credential as byte strings, one single-choice answer.
const one = `a5000501825820${signal.txHash}000203038200581c${stakeKeyHash.to_hex()}048183010102`;

test('matches the CDDL byte-for-byte for one Stakeholder response', () => {
  expect(stakeholderResponseMetadata(stakeKeyHash, [signal]).to_hex()).toBe(
    `a111820181${one}`,
  );
});

test('matches the CDDL byte-for-byte for five responses under one label', () => {
  const batch = [
    signal,
    ...[1, 2, 3, 4].map((index) => ({ ...signal, index })),
  ];
  const suffix = `0203038200581c${stakeKeyHash.to_hex()}048183010102`;
  const entries = ['00', '01', '02', '03', '04']
    .map((index) => `a5000501825820${signal.txHash}${index}${suffix}`)
    .join('');
  expect(stakeholderResponseMetadata(stakeKeyHash, batch).to_hex()).toBe(
    `a111820185${entries}`,
  );
});

test('rejects empty or repeated survey references and invalid wire values', () => {
  for (const batch of [
    [],
    [signal, { ...signal, option: 0 }],
    [{ ...signal, txHash: 'zz'.repeat(32) }],
    [{ ...signal, index: 65536 }],
    [{ ...signal, question: -1 }],
    [{ ...signal, option: 3 }],
    [{ ...signal, note: { uri: 'ipfs://cid', hash: 'ab'.repeat(32) } }],
    [
      {
        ...signal,
        note: {
          uri: 'ipfs://bafkreigh2akiscaildcpu5lryd7x2o2wryvka4nwjtncfi6s42sfs7hndu',
          hash: 'ab'.repeat(31),
        },
      },
    ],
  ]) {
    expect(() => stakeholderResponseMetadata(stakeKeyHash, batch)).toThrow();
  }
});

const cid = 'bafkreigh2akiscaildcpu5lryd7x2o2wryvka4nwjtncfi6s42sfs7hndu';

test('encodes only the IPFS anchor (hash of exact public JSON bytes)', () => {
  const document = publicSignalNote('Gov action: yes ✅');
  expect(document.toString('utf8')).toBe(
    '{"version":1,"kind":"voting-center-public-note","note":"Gov action: yes ✅"}',
  );
  const anchor = publicSignalNoteAnchor(cid, document);
  expect(anchor).toEqual({
    uri: `ipfs://${cid}`,
    hash: '96addd9167c10c48a5c9d2ca6f796d1ebd80b911a0ceaba2946f0247f2f4fa02',
  });
  const metadata = stakeholderResponseMetadata(stakeKeyHash, [
    { ...signal, note: anchor },
  ]);
  const fields = metadata.get(label).as_list().get(1).as_list().get(0).as_map();
  const wireAnchor = fields.get_i32(5).as_list();
  const chunks = wireAnchor.get(0).as_list();
  expect(chunks.get(0).as_text()).toHaveLength(64);
  expect(chunks.get(0).as_text() + chunks.get(1).as_text()).toBe(anchor.uri);
  expect(Buffer.from(wireAnchor.get(1).as_bytes()).toString('hex')).toBe(
    anchor.hash,
  );
  expect(metadata.to_hex()).not.toContain(
    Buffer.from('Gov action').toString('hex'),
  );
});

test('enforces the public note limit, including supplementary-plane characters', () => {
  expect(() => publicSignalNote('👍'.repeat(5_000))).not.toThrow();
  expect(() => publicSignalNote('👍'.repeat(5_001))).toThrow();
  expect(() => publicSignalNote('  \n')).toThrow();
  expect(() => publicSignalNoteAnchor('cid/path', Buffer.from('hi'))).toThrow();
});

test('uses the same stake key in the response and transaction required signers', () => {
  const platformHash = C.Ed25519KeyHash.from_hex('ef'.repeat(28));
  const address = C.EnterpriseAddress.new(
    0,
    C.Credential.from_keyhash(platformHash),
  ).to_address();
  const metadata = stakeholderResponseMetadata(stakeKeyHash, [signal]);
  const draft = buildFeeTransaction({
    mode: 'sponsored',
    platformAddress: address,
    platformInputs: [
      C.TransactionUnspentOutput.new(
        C.TransactionInput.new(C.TransactionHash.from_hex('01'.repeat(32)), 0),
        C.TransactionOutput.new(
          address,
          C.Value.new(C.BigNum.from_str('5000000')),
        ),
      ),
    ],
    signer: stakeKeyHash,
    intent: { role: 'delegator', metadata },
    ttl: 500,
    protocol: {
      min_fee_a: 44,
      min_fee_b: 155381,
      key_deposit: '2000000',
      pool_deposit: '500000000',
      coins_per_utxo_size: '4310',
      max_val_size: 5000,
      max_tx_size: 16384,
    },
  });
  const tx = C.FixedTransaction.from_hex(draft.unsignedTx);
  expect(tx.body().required_signers()?.to_js_value()).toEqual([
    stakeKeyHash.to_hex(),
  ]);
  expect(tx.auxiliary_data()?.metadata()?.to_hex()).toBe(`a111820181${one}`);
});

test('admits committee script responses but not pool or stakeholder script roles', () => {
  const voter = { scriptHash: C.ScriptHash.from_hex('ab'.repeat(28)) };
  const metadata = cip179ResponseMetadata(2, voter, [signal]);
  const response = metadata
    .get(label)
    .as_list()
    .get(1)
    .as_list()
    .get(0)
    .as_map();
  expect(response.get_i32(2).as_int().as_i32()).toBe(2);
  expect(response.get_i32(3).as_list().get(0).as_int().as_i32()).toBe(1);
  for (const role of [1, 3] as const)
    expect(() => cip179ResponseMetadata(role, voter, [signal])).toThrow();
});
