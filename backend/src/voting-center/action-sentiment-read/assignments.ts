import { createHash } from 'node:crypto';
import type { EntityManager } from 'typeorm';
import { canonicalActionId } from '../../governance/action-id';
import { surveyReferenceList } from './contract';

/** App-owned candidates only. The gateway adds verified on-chain links and
 * checks confirmation, cancellation, expiry and choice mapping for all refs. */
export async function sentimentAssignments(db: EntityManager, action: string) {
  const refs = surveyReferenceList.parse(
    await db.query(
      `
    SELECT survey_tx_hash AS "txHash", survey_index AS index, 'pinned' AS source
      FROM voting_center_survey_pin WHERE proposal_id = $1
    UNION ALL
    SELECT tx_hash AS "txHash", survey_index AS index, 'platform' AS source
      FROM voting_center_survey_definition WHERE proposal_id = $1
    ORDER BY source, "txHash", index LIMIT 65`,
      [canonicalActionId(action)],
    ),
  );
  const encoded = JSON.stringify(refs);
  return {
    encoded,
    hash: createHash('sha256').update(encoded).digest('hex'),
  };
}
