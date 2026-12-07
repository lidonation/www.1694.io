import type * as C from '@emurgo/cardano-serialization-lib-nodejs';
import type { SurveyAssignment } from '../action-surveys/action-surveys.contract';
import type { VotingIntent } from '../voting-center-fees/fees.contract';
import { drepBatchIntent } from './drep-batch-intent';
import type { VoteDraftRequest } from './drep-vote.contract';

export function drepVoteIntent(
  key: C.Ed25519KeyHash,
  action: string,
  choice: VoteDraftRequest['choice'],
  rationale: VoteDraftRequest['rationale'],
  survey: SurveyAssignment | null,
): VotingIntent {
  return drepBatchIntent(key, [{ action, choice, rationale, survey }]);
}
