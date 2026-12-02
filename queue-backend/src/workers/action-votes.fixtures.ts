import * as C from '@emurgo/cardano-serialization-lib-nodejs';
export function bodyVoteFixture(role: 'spo' | 'constitutional_committee') {
  const key = C.Ed25519KeyHash.from_hex('11'.repeat(28));
  const voter =
    role === 'spo'
      ? C.Voter.new_stake_pool_key_hash(key)
      : C.Voter.new_constitutional_committee_hot_credential(
          C.Credential.from_keyhash(key),
        );
  const action = C.GovernanceActionId.new(
    C.TransactionHash.from_hex('22'.repeat(32)),
    0,
  );
  const votes = C.VotingProcedures.new();
  votes.insert(
    voter,
    action,
    C.VotingProcedure.new_with_anchor(
      C.VoteKind.No,
      C.Anchor.new(
        C.URL.new('ipfs://rationale'),
        C.AnchorDataHash.from_hex('33'.repeat(32)),
      ),
    ),
  );
  const body = C.TransactionBody.new_tx_body(
    C.TransactionInputs.new(),
    C.TransactionOutputs.new(),
    C.BigNum.from_str('0'),
  );
  body.set_voting_procedures(votes);
  const tx = C.Transaction.new(body, C.TransactionWitnessSet.new());
  const cbor = tx.to_hex();
  return {
    cbor,
    txHash: C.FixedTransaction.from_hex(cbor).transaction_hash().to_hex(),
    certIndex: 0,
    voter: key.to_bech32(role === 'spo' ? 'pool' : 'cc_hot'),
    voterRole: role,
    proposalTxHash: '22'.repeat(32),
    proposalIndex: 0,
    vote: 'no' as const,
  };
}
