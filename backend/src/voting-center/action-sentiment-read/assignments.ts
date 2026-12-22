import { createHash } from 'node:crypto';
import {
  presentationHashes,
  type SurveySource,
} from '../../action-surveys/action-survey.store';
import { surveyReferenceList } from './contract';

/** Platform surveys the chain holds for the action. The gateway adds verified
 * on-chain links and checks confirmation, cancellation, expiry and choice mapping. */
export async function sentimentAssignments(
  { surveys, owner }: SurveySource,
  action: string,
) {
  const hashes = presentationHashes(action);
  const owned = owner ? (await surveys.owned(owner)).rows : [];
  const refs = surveyReferenceList.parse(
    owned
      .filter((s) => s.content_anchor && hashes.includes(s.content_anchor.hash))
      .map((s) => ({
        txHash: s.tx_hash,
        index: s.survey_index,
        source: 'platform' as const,
      }))
      .sort((a, b) => a.txHash.localeCompare(b.txHash) || a.index - b.index)
      .slice(0, 65),
  );
  const encoded = JSON.stringify(refs);
  return {
    encoded,
    hash: createHash('sha256').update(encoded).digest('hex'),
  };
}
