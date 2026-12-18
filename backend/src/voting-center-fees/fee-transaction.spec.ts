import * as C from '@emurgo/cardano-serialization-lib-nodejs';
import { describe, expect, it, vi } from 'vitest';
import {
  BATCH_TX_SIZE_MARGIN,
  buildFeeTransaction,
  verifyWalletWitnesses,
} from './fee-transaction';
import { drepVoteIntent } from '../voting-center/drep-vote-intent';
import {
  drepBatchIntent,
  type ResolvedBatchVote,
} from '../voting-center/drep-batch-intent';
import { packDrepVotes } from '../voting-center/drep-batch-packing';

const platform = C.PrivateKey.generate_ed25519();
const role = C.PrivateKey.generate_ed25519();
const payer = C.PrivateKey.generate_ed25519();
const address = (key: C.PrivateKey) =>
  C.EnterpriseAddress.new(
    0,
    C.Credential.from_keyhash(key.to_public().hash()),
  ).to_address();
const input = (key: C.PrivateKey, index: number, amount: string) =>
  C.TransactionUnspentOutput.new(
    C.TransactionInput.new(C.TransactionHash.from_hex('01'.repeat(32)), index),
    C.TransactionOutput.new(
      address(key),
      C.Value.new(C.BigNum.from_str(amount)),
    ),
  );
const metadata = C.GeneralTransactionMetadata.new();
metadata.insert(
  C.BigNum.from_str('17'),
  C.TransactionMetadatum.new_text('fixture'),
);
const options = {
  mode: 'sponsored' as const,
  platformAddress: address(platform),
  platformInputs: [input(platform, 0, '5000000')],
  signer: role.to_public().hash(),
  intent: { role: 'delegator' as const, metadata },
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
};

function sign(hash: C.TransactionHash, ...keys: C.PrivateKey[]) {
  const witnesses = C.TransactionWitnessSet.new();
  const vkeys = C.Vkeywitnesses.new();
  for (const key of keys) vkeys.add(C.make_vkey_witness(hash, key));
  witnesses.set_vkeys(vkeys);
  return witnesses.to_hex();
}

describe('Voting Center fee transactions', () => {
  it('sponsors only the fee and locks the signer and metadata', () => {
    const draft = buildFeeTransaction(options);
    const tx = C.FixedTransaction.from_hex(draft.unsignedTx);
    const body = tx.body();
    expect(body.required_signers()?.to_js_value()).toEqual([
      options.signer.to_hex(),
    ]);
    expect(tx.auxiliary_data()?.metadata()?.to_hex()).toBe(metadata.to_hex());
    expect(body.outputs().len()).toBe(1);
    expect(body.outputs().get(0).address().to_hex()).toBe(
      address(platform).to_hex(),
    );
    expect(
      BigInt(body.outputs().get(0).amount().coin().to_str()) +
        BigInt(draft.feeLovelace),
    ).toBe(5_000_000n);
    expect(
      verifyWalletWitnesses(
        tx,
        draft.walletSigners,
        sign(tx.transaction_hash(), role),
      ),
    ).toHaveLength(1);
    expect(() =>
      verifyWalletWitnesses(
        tx,
        draft.walletSigners,
        sign(tx.transaction_hash(), role, payer),
      ),
    ).toThrow();
    const changed = tx.body();
    changed.set_ttl(C.BigNum.from_str('501'));
    const altered = C.FixedTransaction.new_from_body_bytes(changed.to_bytes());
    altered.sign_and_add_vkey_signature(role);
    expect(() =>
      verifyWalletWitnesses(tx, draft.walletSigners, altered.to_hex()),
    ).toThrow();
    expect(() =>
      verifyWalletWitnesses(
        tx,
        draft.walletSigners,
        sign(altered.transaction_hash(), role),
      ),
    ).toThrow();
  });

  it('uses the person’s funds for a donation even when the platform pays the fee', () => {
    const walletInputs = [input(payer, 1, '5000000')];
    for (const mode of ['sponsored', 'self-pay'] as const) {
      const draft = buildFeeTransaction({
        ...options,
        mode,
        donation: 2_000_000n,
        walletInputs,
        walletAddress: address(payer),
      });
      const tx = C.FixedTransaction.from_hex(draft.unsignedTx);
      const body = tx.body();
      const outputs = Array.from({ length: body.outputs().len() }, (_, i) =>
        body.outputs().get(i),
      );
      expect(body.inputs().len()).toBe(mode === 'sponsored' ? 2 : 1);
      expect(outputs[0].address().to_hex()).toBe(address(platform).to_hex());
      expect(outputs[0].amount().coin().to_str()).toBe('2000000');
      const change = outputs.find(
        (output) => output.address().to_hex() === address(payer).to_hex(),
      );
      expect(BigInt(change.amount().coin().to_str())).toBe(
        3_000_000n - (mode === 'self-pay' ? BigInt(draft.feeLovelace) : 0n),
      );
      expect(
        verifyWalletWitnesses(
          tx,
          draft.walletSigners,
          sign(tx.transaction_hash(), role, payer),
        ),
      ).toHaveLength(2);
    }
    expect(() =>
      buildFeeTransaction({
        ...options,
        donation: 1_999_999n,
        walletInputs,
        walletAddress: address(payer),
      }),
    ).toThrow();
  });
});

describe('DRep vote with survey response', () => {
  const action = `${'ab'.repeat(32)}#3`;
  const rationale = { url: `ipfs://b${'a'.repeat(65)}`, hash: 'cd'.repeat(32) };
  it.each(['linked', 'pinned', 'platform', null] as const)(
    'encodes the vote, identical rationale and correct signer proof (%s)',
    (source) => {
      const survey = source && {
        source,
        txHash: 'ef'.repeat(32),
        index: 4,
        question: 2,
        options: { yes: 2, no: 0, abstain: 1 },
      };
      const intent = drepVoteIntent(
        options.signer,
        action,
        'yes',
        rationale,
        survey,
      );
      const draft = buildFeeTransaction({ ...options, intent });
      const tx = C.FixedTransaction.from_hex(draft.unsignedTx);
      const body = tx.body();
      const voters = body.voting_procedures();
      const voter = C.Voter.new_drep_credential(
        C.Credential.from_keyhash(options.signer),
      );
      const id = C.GovernanceActionId.new(
        C.TransactionHash.from_hex('ab'.repeat(32)),
        3,
      );
      const vote = voters.get(voter, id);
      expect(vote.vote_kind()).toBe(C.VoteKind.Yes);
      expect(vote.anchor()?.url().url()).toBe(rationale.url);
      expect(vote.anchor()?.anchor_data_hash().to_hex()).toBe(rationale.hash);
      expect(body.required_signers()?.to_js_value() ?? []).toEqual(
        source && source !== 'linked' ? [options.signer.to_hex()] : [],
      );
      const metadata = tx
        .auxiliary_data()
        ?.metadata()
        ?.get(C.BigNum.from_str('17'));
      if (source) {
        const response = metadata.as_list().get(1).as_list().get(0).as_map();
        expect(response.get_i32(2).as_int().as_i32()).toBe(0);
        expect(response.get_i32(1).as_list().get(0).as_bytes()).toEqual(
          Uint8Array.from(Buffer.from('ef'.repeat(32), 'hex')),
        );
        expect(response.get_i32(3).as_list().get(1).as_bytes()).toEqual(
          options.signer.to_bytes(),
        );
        expect(
          response
            .get_i32(4)
            .as_list()
            .get(0)
            .as_list()
            .get(1)
            .as_int()
            .as_i32(),
        ).toBe(2);
        expect(
          response
            .get_i32(4)
            .as_list()
            .get(0)
            .as_list()
            .get(2)
            .as_int()
            .as_i32(),
        ).toBe(2);
        const anchor = response.get_i32(5).as_list();
        expect(
          anchor.get(0).as_list().get(0).as_text() +
            anchor.get(0).as_list().get(1).as_text(),
        ).toBe(rationale.url);
        expect(Buffer.from(anchor.get(1).as_bytes()).toString('hex')).toBe(
          rationale.hash,
        );
      } else expect(metadata).toBeUndefined();
      expect(
        verifyWalletWitnesses(
          tx,
          draft.walletSigners,
          sign(tx.transaction_hash(), role),
        ),
      ).toHaveLength(1);
      expect(() =>
        verifyWalletWitnesses(
          tx,
          draft.walletSigners,
          sign(tx.transaction_hash(), payer),
        ),
      ).toThrow();
    },
  );
});

it('packs and measures actual signed CBOR with individual vote anchors and CIP-179 answers', () => {
  vi.stubEnv('CARDANO_NETWORK', 'preview');
  const key = role.to_public().hash();
  const hash = (n: number) => n.toString(16).padStart(64, '0');
  const votes: ResolvedBatchVote[] = Array.from({ length: 20 }, (_, i) => ({
    action: `${hash(i + 100)}#0`,
    choice: i % 2 ? 'no' : 'yes',
    rationale:
      i % 2 ? { url: `ipfs://Qm${'a'.repeat(44)}`, hash: hash(i + 400) } : null,
    includeSurvey: true,
    survey: {
      txHash: hash(i + 300),
      index: 0,
      question: 0,
      options: { yes: 0, no: 1, abstain: 2 },
      source: i % 2 ? 'pinned' : 'linked',
    },
  }));
  const maxTxSize = 1200;
  const groups = packDrepVotes(votes, (group) =>
    buildFeeTransaction({
      ...options,
      intent: drepBatchIntent(key, group),
      protocol: { ...options.protocol, max_tx_size: maxTxSize },
      sizeMargin: BATCH_TX_SIZE_MARGIN,
    }),
  );
  vi.unstubAllEnvs();
  expect(groups.length).toBeGreaterThan(1);
  expect(groups.flatMap((group) => group.votes)).toEqual(votes);
  for (const group of groups) {
    const tx = C.FixedTransaction.from_hex(group.unsignedTx);
    tx.sign_and_add_vkey_signature(role);
    tx.sign_and_add_vkey_signature(platform);
    const aux = tx.auxiliary_data();
    expect(
      JSON.parse(
        C.decode_metadatum_to_json_str(
          aux.metadata().get(C.BigNum.from_str('16940')),
          C.MetadataJsonSchema.BasicConversions,
        ),
      ),
    ).toEqual({ app: '1694.io', v: 1 });
    expect(tx.body().auxiliary_data_hash().to_hex()).toBe(
      C.hash_auxiliary_data(aux).to_hex(),
    );
    expect(tx.to_bytes().length).toBe(group.size);
    expect(group.size + BATCH_TX_SIZE_MARGIN).toBeLessThanOrEqual(maxTxSize);
    const procedure = tx.body().voting_procedures();
    const voter = procedure.get_voters().get(0);
    expect(procedure.get_governance_action_ids_by_voter(voter).len()).toBe(
      group.votes.length,
    );
    for (const { action, choice, rationale } of group.votes) {
      const id = C.GovernanceActionId.new(
        C.TransactionHash.from_hex(action.split('#')[0]),
        0,
      );
      const vote = procedure.get(voter, id);
      expect(vote.vote_kind()).toBe(
        choice === 'yes' ? C.VoteKind.Yes : C.VoteKind.No,
      );
      expect(vote.anchor()?.anchor_data_hash().to_hex()).toBe(rationale?.hash);
    }
    const label = tx
      .auxiliary_data()
      ?.metadata()
      ?.get(C.BigNum.from_str('17'))
      ?.as_list();
    expect(label?.get(1).as_list().len()).toBe(group.votes.length);
    if (group.votes.some((vote) => vote.survey?.source === 'pinned'))
      expect(tx.body().required_signers()?.to_js_value()).toEqual([
        key.to_hex(),
      ]);
  }
});
