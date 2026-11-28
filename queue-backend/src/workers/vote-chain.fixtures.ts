import * as C from '@emurgo/cardano-serialization-lib-nodejs';
export function voteFixture(script = false, anchor = true) {
  const hash = '11'.repeat(28);
  const cred = script
    ? C.Credential.from_scripthash(C.ScriptHash.from_hex(hash))
    : C.Credential.from_keyhash(C.Ed25519KeyHash.from_hex(hash));
  const voter = C.Voter.new_drep_credential(cred);
  const action = C.GovernanceActionId.new(
    C.TransactionHash.from_hex('22'.repeat(32)),
    3,
  );
  const procedures = C.VotingProcedures.new();
  procedures.insert(
    voter,
    action,
    anchor
      ? C.VotingProcedure.new_with_anchor(
          C.VoteKind.Yes,
          C.Anchor.new(
            C.URL.new('ipfs://vote-anchor'),
            C.AnchorDataHash.from_hex('33'.repeat(32)),
          ),
        )
      : C.VotingProcedure.new(C.VoteKind.Yes),
  );
  const body = C.TransactionBody.new_tx_body(
    C.TransactionInputs.new(),
    C.TransactionOutputs.new(),
    C.BigNum.from_str('0'),
  );
  body.set_voting_procedures(procedures);
  const tx = C.Transaction.new(body, C.TransactionWitnessSet.new());
  const cbor = tx.to_hex();
  const txHash = C.FixedTransaction.from_hex(cbor).transaction_hash().to_hex();
  return {
    cbor,
    txHash,
    certIndex: 2,
    voter: C.DRep.new_from_credential(cred).to_bech32(false),
    proposalTxHash: action.transaction_id().to_hex(),
    proposalIndex: 3,
    vote: 'yes' as const,
  };
}
