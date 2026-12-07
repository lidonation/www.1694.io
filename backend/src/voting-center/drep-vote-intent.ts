import * as C from '@emurgo/cardano-serialization-lib-nodejs';
import {
  DREP,
  type SurveyAssignment,
} from '../action-surveys/action-surveys.contract';
import type { VotingIntent } from '../voting-center-fees/fees.contract';
import { cip179ResponseMetadata } from './delegator-signal-metadata';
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
  intent.metadata = cip179ResponseMetadata(DREP, key, [
    {
      txHash: survey.txHash,
      index: survey.index,
      question: survey.question,
      option: survey.options[choice],
      note: rationale
        ? { uri: rationale.url, hash: rationale.hash }
        : undefined,
    },
  ]);
  return intent;
}
