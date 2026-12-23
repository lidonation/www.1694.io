import * as C from '@emurgo/cardano-serialization-lib-nodejs';
import { transactionMetadata } from './transaction-attribution';
import { blake2bHex } from 'blakejs';
import {
  CHOICES,
  PLATFORM_SURVEY_ROLES,
  type SurveyVoterRole,
} from './action-surveys.contract';
import { definitionPayload, encodeCip179Metadata } from './cip179-metadata';
import { inputRef, transactionConfig } from './transaction-config';

/** How long a definition batch may wait to land. */
export const BATCH_TTL_SLOTS = 300;

/**
 * CIP-179 rejects a definition whose end epoch is not after its inclusion epoch, so a batch
 * built for epoch N must not be valid in epoch N + 1. One slot is one second since Shelley.
 */
export function batchTtl(
  tip: { slot: number; time: number },
  epochEndsAt: number,
) {
  const ttl = Math.min(
    tip.slot + BATCH_TTL_SLOTS,
    tip.slot + (epochEndsAt - tip.time) - 1,
  );
  return ttl > tip.slot ? ttl : null;
}

/**
 * The title inside the published document. It is part of the hash that marks an
 * action's survey as published; the site shows its own title, by action name.
 */
export const presentationTitle = (action: string) =>
  `Stakeholders view on gov action ${action}`;

/**
 * Titles of documents already on chain. A platform survey is recognised by its
 * document's hash, so dropping one would publish that action's survey again.
 */
export const formerPresentationTitles = (action: string) => [
  `Voting Center signal for ${action}`,
];

export function presentation(
  action: string,
  title = presentationTitle(action),
) {
  return Buffer.from(
    JSON.stringify({
      specVersion: 5,
      kind: 'cardano-survey-presentation',
      governanceActionId: action,
      title,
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
  return encodeCip179Metadata(
    definitionPayload(
      definitions.map(
        ({ endEpoch, uri, document, roles = PLATFORM_SURVEY_ROLES }) => ({
          owner: [0, owner],
          title: '',
          description: '',
          roles,
          endEpoch,
          mode: [0],
          questions: [
            {
              type: 1,
              prompt: '',
              optionsOrCount: CHOICES.length,
              required: true,
            },
          ],
          anchor: { uri, hash: blake2bHex(document, undefined, 32) },
        }),
      ),
    ),
  );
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
  builder.set_metadata(
    transactionMetadata(wallet.address.network_id(), metadata) ?? metadata,
  );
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
    const unsignedTx = tx.to_hex();
    tx.sign_and_add_vkey_signature(wallet.key);
    return {
      hash: tx.transaction_hash().to_hex(),
      cbor: tx.to_hex(),
      unsignedTx,
      inputs: [...used],
      ttl,
    };
  }
  throw new Error('No platform inputs can fund the survey definition batch');
}
