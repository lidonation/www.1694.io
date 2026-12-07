import * as C from '@emurgo/cardano-serialization-lib-nodejs';
import {
  DREP,
  type SurveyAssignment,
} from '../action-surveys/action-surveys.contract';
import {
  feeError,
  type VotingIntent,
} from '../voting-center-fees/fees.contract';
import { cip179ResponseMetadata } from './delegator-signal-metadata';
import type { BatchBuildRequest } from './drep-batch.contract';

export type ResolvedBatchVote = Pick<
  BatchBuildRequest['votes'][number],
  'action' | 'choice' | 'rationale'
> & {
  survey: SurveyAssignment | null;
};

const kinds = {
  yes: C.VoteKind.Yes,
  no: C.VoteKind.No,
  abstain: C.VoteKind.Abstain,
};

export function drepBatchIntent(
  key: C.Ed25519KeyHash,
  items: ResolvedBatchVote[],
): VotingIntent {
  const votes = C.VotingBuilder.new();
  const voter = C.Voter.new_drep_credential(C.Credential.from_keyhash(key));
  const seen = new Set<string>();
  const responses = items.flatMap(({ action, choice, rationale, survey }) => {
    const [hash, index] = action.split('#');
    votes.add(
      voter,
      C.GovernanceActionId.new(C.TransactionHash.from_hex(hash), Number(index)),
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
    if (!survey) return [];
    const ref = `${survey.txHash}#${survey.index}`;
    // There is only one response per credential and survey in a transaction.
    if (seen.has(ref)) return feeError('batch_duplicate_survey', 422);
    seen.add(ref);
    return [
      {
        txHash: survey.txHash,
        index: survey.index,
        question: survey.question,
        option: survey.options[choice],
        note: rationale
          ? { uri: rationale.url, hash: rationale.hash }
          : undefined,
      },
    ];
  });
  return {
    role: 'drep',
    votes,
    requireExplicitSigner: items.some(
      ({ survey }) => survey !== null && survey.source !== 'linked',
    ),
    metadata: responses.length
      ? cip179ResponseMetadata(DREP, key, responses)
      : undefined,
  };
}
