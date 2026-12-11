import * as C from '@emurgo/cardano-serialization-lib-nodejs';

export interface NativeVoteWitnessInput {
  /** Expected chain-resolved voter kind. Existing DRep callers keep their default. */
  voterRole?: 'drep' | 'committee';
  /** Canonical transaction retained by the builder, never a body from a wallet. */
  unsignedTx: string;
  /** Hash of the voter's chain-resolved native script. */
  scriptHash: string;
  /** Current slot from the chain gateway for this transaction's network. */
  tipSlot: number;
  /** Individual vkey witnesses for this body, in CBOR hex. */
  witnessCbors: readonly string[];
  /** Payment keys derived from the transaction's selected fee inputs. */
  fundingKeyHashes: readonly string[];
}

interface SignerProgress {
  signedKeys: string[];
  missingKeys: string[];
}

export type NativeVoteWitnessResult =
  | { state: 'expired' }
  | ({ state: 'collecting' } & SignerProgress)
  | ({ state: 'complete'; signedTx: string } & SignerProgress);

function items<T>(list: { len(): number; get(index: number): T }): T[] {
  return Array.from({ length: list.len() }, (_, index) => list.get(index));
}

interface ValidityInterval {
  start?: bigint;
  end: bigint;
}

export function satisfiesScript(
  script: C.NativeScript,
  keys: ReadonlySet<string>,
  { start, end }: ValidityInterval,
): boolean {
  const interval = { start, end };
  switch (script.kind()) {
    case C.NativeScriptKind.ScriptPubkey:
      return keys.has(script.as_script_pubkey().addr_keyhash().to_hex());
    case C.NativeScriptKind.ScriptAll:
      return items(script.as_script_all().native_scripts()).every((child) =>
        satisfiesScript(child, keys, interval),
      );
    case C.NativeScriptKind.ScriptAny:
      return items(script.as_script_any().native_scripts()).some((child) =>
        satisfiesScript(child, keys, interval),
      );
    case C.NativeScriptKind.ScriptNOfK: {
      const threshold = script.as_script_n_of_k();
      return (
        items(threshold.native_scripts()).filter((child) =>
          satisfiesScript(child, keys, interval),
        ).length >= threshold.n()
      );
    }
    case C.NativeScriptKind.TimelockStart:
      return (
        start !== undefined &&
        start >= BigInt(script.as_timelock_start().slot_bignum().to_str())
      );
    case C.NativeScriptKind.TimelockExpiry:
      return end <= BigInt(script.as_timelock_expiry().slot_bignum().to_str());
  }
  return false;
}

/** Validate native vote progress only. The caller still owns authorisation,
 * draft/version checks, input liveness, fee policy and the submission lock. */
export function collectNativeVoteWitnesses({
  voterRole = 'drep',
  unsignedTx,
  scriptHash,
  tipSlot,
  witnessCbors,
  fundingKeyHashes,
}: NativeVoteWitnessInput): NativeVoteWitnessResult {
  if (!Number.isSafeInteger(tipSlot) || tipSlot < 0)
    throw new Error('invalid_tip_slot');
  const tx = C.FixedTransaction.from_hex(unsignedTx);
  const body = tx.body();
  const witnessSet = tx.witness_set();
  const scripts = witnessSet.native_scripts();
  const votes = body.voting_procedures();
  const voters = votes?.get_voters();
  const voter = voters?.len() === 1 ? voters.get(0) : undefined;
  let credential: C.Credential | undefined;
  if (voterRole === 'committee')
    credential = voter?.to_constitutional_committee_hot_credential();
  else if (voterRole === 'drep') credential = voter?.to_drep_credential();
  if (
    !voter ||
    credential?.to_scripthash()?.to_hex() !== scriptHash ||
    votes.get_governance_action_ids_by_voter(voter).len() !== 1 ||
    scripts?.len() !== 1 ||
    scripts.get(0).hash().to_hex() !== scriptHash ||
    witnessSet.vkeys()?.len() ||
    witnessSet.bootstraps()?.len() ||
    witnessSet.plutus_scripts()?.len() ||
    witnessSet.plutus_data()?.len() ||
    witnessSet.redeemers()?.len() ||
    !tx.is_valid()
  ) {
    throw new Error('invalid_native_vote');
  }
  const expiresAt = body.ttl_bignum();
  if (!expiresAt) throw new Error('missing_vote_ttl');
  const end = BigInt(expiresAt.to_str());
  if (BigInt(tipSlot) >= end) return { state: 'expired' };
  const startSlot = body.validity_start_interval_bignum();
  const start = startSlot && BigInt(startSlot.to_str());
  if (start !== undefined && start >= end)
    throw new Error('invalid_vote_validity_interval');

  const script = scripts.get(0);
  const eligible = new Set(
    items(script.get_required_signers()).map((key) => key.to_hex()),
  );
  const required = body.required_signers();
  const named = new Set(
    required ? items(required).map((key) => key.to_hex()) : [],
  );
  if ([...named].some((key) => !eligible.has(key)))
    throw new Error('invalid_named_signer');
  const signers = named.size ? named : eligible;
  if (!signers.size || !satisfiesScript(script, signers, { start, end }))
    throw new Error('native_script_unsatisfied');
  const funding = new Set(fundingKeyHashes);
  if ([...funding].some((key) => eligible.has(key) && !signers.has(key)))
    throw new Error('invalid_funding_signer');
  const hash = tx.transaction_hash().to_bytes();
  const verified = new Map<string, C.Vkeywitness>();
  for (const cbor of witnessCbors) {
    const witness = C.Vkeywitness.from_hex(cbor);
    const key = witness.vkey().public_key();
    const keyHash = key.hash().to_hex();
    if (!signers.has(keyHash) && !funding.has(keyHash))
      throw new Error('unexpected_witness_key');
    if (!key.verify(hash, witness.signature()))
      throw new Error('invalid_witness_signature');
    verified.set(keyHash, witness);
  }
  const signedKeys = [...signers].filter((key) => verified.has(key)).sort();
  const missingKeys = [...signers].filter((key) => !verified.has(key)).sort();
  if (
    (named.size && missingKeys.length) ||
    !satisfiesScript(script, new Set(signedKeys), { start, end }) ||
    [...funding].some((key) => !verified.has(key))
  ) {
    return { state: 'collecting', signedKeys, missingKeys };
  }
  for (const key of [...verified.keys()].sort())
    tx.add_vkey_witness(verified.get(key));
  return {
    state: 'complete',
    signedKeys,
    missingKeys: [],
    signedTx: tx.to_hex(),
  };
}
