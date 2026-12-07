import * as C from '@emurgo/cardano-serialization-lib-nodejs';
import { blake2bHex } from 'blakejs';
import { CHOICES, DREP, STAKEHOLDER } from './action-surveys.contract';
import {
  inputRef,
  transactionConfig,
} from '../voting-center-fees/fee-transaction';

const int = (n: number) => C.TransactionMetadatum.new_int(C.Int.new_i32(n));
const text = (value: string) => C.TransactionMetadatum.new_text(value);
const bytes = (hex: string) =>
  C.TransactionMetadatum.new_bytes(Buffer.from(hex, 'hex'));
const list = (...values: C.TransactionMetadatum[]) => {
  const out = C.MetadataList.new();
  for (const value of values) out.add(value);
  return C.TransactionMetadatum.new_list(out);
};

export function presentation(action: string) {
  return Buffer.from(
    JSON.stringify({
      specVersion: 5,
      kind: 'cardano-survey-presentation',
      governanceActionId: action,
      title: `Voting Center signal for ${action}`,
      description: 'Signal your position on this Cardano governance action.',
      questions: [
        {
          prompt: 'What is your position on this governance action?',
          options: CHOICES,
        },
      ],
    }),
  );
}

export function definitionMetadata(
  owner: string,
  definitions: { endEpoch: number; uri: string; document: Buffer }[],
) {
  const payload = definitions.map(({ endEpoch, uri, document }) => {
    const fields = C.MetadataMap.new();
    const uriChunks = uri.match(/.{1,64}/g) ?? [];
    [
      int(5),
      list(int(0), bytes(owner)),
      text(''),
      text(''),
      list(int(DREP), int(STAKEHOLDER)),
      int(endEpoch),
      list(int(0)),
      list(list(int(1), text(''), int(CHOICES.length), int(1))),
      list(
        uriChunks.length === 1
          ? text(uriChunks[0])
          : list(...uriChunks.map(text)),
        bytes(blake2bHex(document, undefined, 32)),
      ),
    ].forEach((value, i) => fields.insert_i32(i, value));
    return C.TransactionMetadatum.new_map(fields);
  });
  const metadata = C.GeneralTransactionMetadata.new();
  metadata.insert(C.BigNum.from_str('17'), list(int(0), list(...payload)));
  return metadata;
}

export function signDefinitions(
  wallet: { key: C.PrivateKey; keyHash: C.Ed25519KeyHash; address: C.Address },
  protocol: unknown,
  ttl: number,
  metadata: C.GeneralTransactionMetadata,
  inputs: C.TransactionUnspentOutput[],
) {
  const { config } = transactionConfig(protocol);
  const builder = C.TransactionBuilder.new(config);
  builder.set_ttl_bignum(C.BigNum.from_str(String(ttl)));
  builder.add_required_signer(wallet.keyHash);
  builder.set_metadata(metadata);
  const used = new Set<string>();
  for (const input of inputs) {
    const ref = inputRef(input.input());
    if (used.has(ref)) continue;
    used.add(ref);
    builder.add_key_input(
      wallet.keyHash,
      input.input(),
      input.output().amount(),
    );
    try {
      builder.add_change_if_needed(wallet.address);
    } catch {
      builder.set_min_fee(C.BigNum.zero());
      continue;
    }
    const tx = C.FixedTransaction.from_bytes(builder.build_tx().to_bytes());
    tx.sign_and_add_vkey_signature(wallet.key);
    return {
      hash: tx.transaction_hash().to_hex(),
      cbor: tx.to_hex(),
      inputs: [...used],
      ttl,
    };
  }
  throw new Error('No platform inputs can fund the survey definition batch');
}
