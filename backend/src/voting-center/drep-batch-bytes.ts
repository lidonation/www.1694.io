import * as C from '@emurgo/cardano-serialization-lib-nodejs';
import { drepBatchIntent, type ResolvedBatchVote } from './drep-batch-intent';

/** Encoded key/value bytes belong to the vote; shared CBOR containers stay in overhead. */
export function drepVoteBytes(key: C.Ed25519KeyHash, vote: ResolvedBatchVote) {
  const intent = drepBatchIntent(key, [vote]);
  const procedures = intent.votes.build();
  const voter = procedures.get_voters().get(0);
  const action = procedures.get_governance_action_ids_by_voter(voter).get(0);
  const response = intent.metadata
    ?.get(C.BigNum.from_str('17'))
    ?.as_list()
    ?.get(1)
    .as_list()
    ?.get(0);
  return (
    action.to_bytes().length +
    procedures.get(voter, action).to_bytes().length +
    (response?.to_bytes().length ?? 0)
  );
}
