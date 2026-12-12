import * as C from '@emurgo/cardano-serialization-lib-nodejs';
import { describe, expect, it } from 'vitest';
import { collectNativeVoteWitnesses } from './native-vote-witnesses';

const keys = Array.from({ length: 4 }, (_, i) =>
  C.PrivateKey.from_normal_bytes(new Uint8Array(32).fill(i + 1)),
);
const keyHashes = keys.map((key) => key.to_public().hash().to_hex());

function fixture(
  required: number[] = [],
  scriptExpiry?: number,
  role: 'drep' | 'committee' = 'drep',
) {
  const scripts = C.NativeScripts.new();
  for (const key of keys.slice(0, 3)) {
    scripts.add(
      C.NativeScript.new_script_pubkey(
        C.ScriptPubkey.new(key.to_public().hash()),
      ),
    );
  }
  let script = C.NativeScript.new_script_n_of_k(C.ScriptNOfK.new(2, scripts));
  if (scriptExpiry !== undefined) {
    const all = C.NativeScripts.new();
    all.add(script);
    all.add(
      C.NativeScript.new_timelock_expiry(
        C.TimelockExpiry.new_timelockexpiry(
          C.BigNum.from_str(String(scriptExpiry)),
        ),
      ),
    );
    script = C.NativeScript.new_script_all(C.ScriptAll.new(all));
  }
  const votes = C.VotingProcedures.new();
  votes.insert(
    role === 'committee'
      ? C.Voter.new_constitutional_committee_hot_credential(
          C.Credential.from_scripthash(script.hash()),
        )
      : C.Voter.new_drep_credential(
          C.Credential.from_scripthash(script.hash()),
        ),
    C.GovernanceActionId.new(C.TransactionHash.from_hex('ab'.repeat(32)), 0),
    C.VotingProcedure.new(C.VoteKind.Yes),
  );
  const body = C.TransactionBody.new_tx_body(
    C.TransactionInputs.new(),
    C.TransactionOutputs.new(),
    C.BigNum.from_str('200000'),
  );
  body.set_voting_procedures(votes);
  body.set_ttl(C.BigNum.from_str('100'));
  if (required.length) {
    const requiredSigners = C.Ed25519KeyHashes.new();
    for (const i of required) requiredSigners.add(keys[i].to_public().hash());
    body.set_required_signers(requiredSigners);
  }
  const nativeScripts = C.NativeScripts.new();
  nativeScripts.add(script);
  const witnessSet = C.TransactionWitnessSet.new();
  witnessSet.set_native_scripts(nativeScripts);
  const tx = C.FixedTransaction.new(
    body.to_bytes(),
    witnessSet.to_bytes(),
    true,
  );
  const witness = (i: number, hash = tx.transaction_hash()) =>
    C.make_vkey_witness(hash, keys[i]).to_hex();
  const collect = (
    witnesses: string[],
    tipSlot = 90,
    fundingKeyHashes: string[] = [],
  ) =>
    collectNativeVoteWitnesses({
      voterRole: role,
      unsignedTx: tx.to_hex(),
      scriptHash: script.hash().to_hex(),
      tipSlot,
      witnessCbors: witnesses,
      fundingKeyHashes,
    });
  return { collect, tx, witness, script };
}

describe.each(['drep', 'committee'] as const)(
  'native %s team vote witness collection',
  (role) => {
    it('combines two distinct signers for an unnamed 2-of-3 script and preserves the exact body', () => {
      const { collect, tx, witness, script } = fixture([], undefined, role);
      expect(collect([witness(0), witness(0)])).toEqual({
        state: 'collecting',
        signedKeys: [keyHashes[0]],
        missingKeys: [keyHashes[1], keyHashes[2]].sort(),
      });
      const result = collect([witness(0), witness(2)]);
      expect(result.state).toBe('complete');
      if (result.state !== 'complete')
        throw new Error('Expected assembled vote');
      const signed = C.FixedTransaction.from_hex(result.signedTx);
      expect(signed.raw_body()).toEqual(tx.raw_body());
      expect(signed.transaction_hash().to_hex()).toBe(
        tx.transaction_hash().to_hex(),
      );
      expect(signed.witness_set().vkeys()?.len()).toBe(2);
      expect(
        signed.witness_set().native_scripts()?.get(0).hash().to_hex(),
      ).toBe(script.hash().to_hex());
    });

    it('refuses a substitute for a named signer, even if the script accepts the substitute', () => {
      const { collect, witness } = fixture([0, 1], undefined, role);
      expect(() => collect([witness(0), witness(2)])).toThrow(
        'unexpected_witness_key',
      );
      expect(collect([witness(0), witness(1)]).state).toBe('complete');
      expect(() => fixture([0], undefined, role).collect([])).toThrow(
        'native_script_unsatisfied',
      );
    });

    it('requires an independent funding witness before assembly', () => {
      const { collect, witness } = fixture([], undefined, role);
      const funding = [keyHashes[3]];
      expect(collect([witness(0), witness(1)], 90, funding).state).toBe(
        'collecting',
      );
      expect(
        collect([witness(0), witness(1), witness(3)], 90, funding).state,
      ).toBe('complete');
    });

    it('rejects signatures made over another body and unrelated wallet keys', () => {
      const { collect, witness } = fixture([], undefined, role);
      expect(() =>
        collect([witness(0, C.TransactionHash.from_hex('01'.repeat(32)))]),
      ).toThrow('invalid_witness_signature');
      expect(() => collect([witness(3)])).toThrow('unexpected_witness_key');
    });

    it('expires at the exclusive TTL, even after a valid first signature', () => {
      const { collect, witness } = fixture([], undefined, role);
      expect(collect([witness(0)], 99).state).toBe('collecting');
      expect(collect([witness(0), witness(1)], 100)).toEqual({
        state: 'expired',
      });
    });

    it('validates script timelocks against the body interval, not just against the current slot', () => {
      expect(() => fixture([], 99, role).collect([])).toThrow(
        'native_script_unsatisfied',
      );
      const { collect, witness } = fixture([], 100, role);
      expect(collect([witness(0), witness(1)]).state).toBe('complete');
    });
  },
);

it('refuses another voter role even with the same script hash', () => {
  const { tx, script } = fixture([], undefined, 'committee');
  const input = {
    unsignedTx: tx.to_hex(),
    scriptHash: script.hash().to_hex(),
    tipSlot: 90,
    witnessCbors: [],
    fundingKeyHashes: [],
  };
  expect(() => collectNativeVoteWitnesses(input)).toThrow(
    'invalid_native_vote',
  );
  expect(() =>
    collectNativeVoteWitnesses({ ...input, voterRole: 'committee' }),
  ).not.toThrow();
});
