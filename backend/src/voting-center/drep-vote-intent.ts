import * as C from '@emurgo/cardano-serialization-lib-nodejs';
import {
  DREP,
  type SurveyAssignment,
} from '../action-surveys/action-surveys.contract';
import {
  anchor,
  bytes,
  CIP179_LABEL,
  int,
  list,
} from '../action-surveys/cip179-metadata';
import type { VotingIntent } from '../voting-center-fees/fees.contract';
import type { VoteDraftRequest } from './drep-vote.contract';

const kinds = {
  yes: C.VoteKind.Yes,
  no: C.VoteKind.No,
  abstain: C.VoteKind.Abstain,
};

export function drepVoteIntent(
  key: C.Ed25519KeyHash,
  action: string,
  choice: VoteDraftRequest['choice'],
  rationale: VoteDraftRequest['rationale'],
  survey: SurveyAssignment | null,
): VotingIntent {
  const [hash, index] = action.split('#');
  const id = C.GovernanceActionId.new(
    C.TransactionHash.from_hex(hash),
    Number(index),
  );
  const votes = C.VotingBuilder.new();
  votes.add(
    C.Voter.new_drep_credential(C.Credential.from_keyhash(key)),
    id,
    rationale
      ? C.VotingProcedure.new_with_anchor(
          kinds[choice],
          C.Anchor.new(
            C.URL.new(rationale.url),
            C.AnchorDataHash.from_hex(rationale.hash),
          ),
        )
      : C.VotingProcedure.new(kinds[choice]),
  );
  const intent: VotingIntent = {
    role: 'drep',
    votes,
    requireExplicitSigner: !!survey && survey.source !== 'linked',
  };
  if (!survey) return intent;
  const fields = C.MetadataMap.new();
  fields.insert_i32(0, int(5));
  fields.insert_i32(1, list(bytes(survey.txHash), int(survey.index)));
  fields.insert_i32(2, int(DREP));
  fields.insert_i32(3, list(int(0), bytes(key.to_hex())));
  fields.insert_i32(
    4,
    list(list(int(1), int(survey.question), int(survey.options[choice]))),
  );
  if (rationale) fields.insert_i32(5, anchor(rationale.url, rationale.hash));
  intent.metadata = C.GeneralTransactionMetadata.new();
  intent.metadata.insert(
    CIP179_LABEL,
    list(int(1), list(C.TransactionMetadatum.new_map(fields))),
  );
  return intent;
}
