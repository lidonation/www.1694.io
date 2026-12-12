import type * as C from '@emurgo/cardano-serialization-lib-nodejs';
import {
  DREP,
  COMMITTEE_MEMBER,
  type SurveyAssignment,
} from '../../action-surveys/action-surveys.contract';
import { cip179ResponseMetadata } from '../delegator-signal-metadata';
import type { VoteDraftRequest } from '../drep-vote.contract';

export type ScriptVoteSurvey =
  | { proof: 'none' | 'unavailable'; metadata?: never }
  | {
      proof: 'vote-binding' | 'required-signers';
      metadata: C.GeneralTransactionMetadata;
    };

/** A linked assignment is resolved from the action, not selected by the wallet. */
export function scriptVoteSurvey(
  kind: 'native' | 'plutus',
  scriptHash: C.ScriptHash,
  choice: VoteDraftRequest['choice'],
  survey: SurveyAssignment | null,
  rationale: VoteDraftRequest['rationale'],
  role: typeof DREP | typeof COMMITTEE_MEMBER = DREP,
): ScriptVoteSurvey {
  if (!survey) return { proof: 'none' };
  if (kind === 'plutus' && survey.source !== 'linked')
    return { proof: 'unavailable' };
  return {
    proof: survey.source === 'linked' ? 'vote-binding' : 'required-signers',
    metadata: cip179ResponseMetadata(role, { scriptHash }, [
      {
        txHash: survey.txHash,
        index: survey.index,
        question: survey.question,
        option: survey.options[choice],
        note: rationale
          ? { uri: rationale.url, hash: rationale.hash }
          : undefined,
      },
    ]),
  };
}
