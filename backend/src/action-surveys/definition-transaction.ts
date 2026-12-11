import * as C from '@emurgo/cardano-serialization-lib-nodejs';
import { blake2bHex } from 'blakejs';
import {
  CHOICES,
  PLATFORM_SURVEY_ROLES,
  type SurveyVoterRole,
} from './action-surveys.contract';
import {
  anchor,
  bytes,
  CIP179_LABEL,
  int,
  list,
  text,
} from './cip179-metadata';
import {
  inputRef,
  transactionConfig,
} from '../voting-center-fees/fee-transaction';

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
  definitions: {
    endEpoch: number;
    uri: string;
    document: Buffer;
    roles?: readonly SurveyVoterRole[];
  }[],
) {
  const payload = definitions.map(
    ({ endEpoch, uri, document, roles = PLATFORM_SURVEY_ROLES }) => {
      const fields = C.MetadataMap.new();
      [
        int(5),
        list(int(0), bytes(owner)),
        text(''),
        text(''),
        list(...roles.map(int)),
        int(endEpoch),
        list(int(0)),
        list(list(int(1), text(''), int(CHOICES.length), int(1))),
        anchor(uri, blake2bHex(document, undefined, 32)),
      ].forEach((value, i) => fields.insert_i32(i, value));
      return C.TransactionMetadatum.new_map(fields);
    },
  );
  const metadata = C.GeneralTransactionMetadata.new();
  metadata.insert(CIP179_LABEL, list(int(0), list(...payload)));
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
