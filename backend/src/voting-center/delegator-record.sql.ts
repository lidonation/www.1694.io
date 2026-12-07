// Find records by the verified signer first, not by scanning public responses.
export const RECORD_ANSWERS_SQL = `WITH responses AS MATERIALIZED (
  SELECT * FROM cip179_responses WHERE credential_hash=$1 AND credential_kind=$2
    AND role=$3 AND counted
), refs AS (SELECT DISTINCT survey_tx_hash,survey_index FROM responses), action_surveys AS (
  SELECT l.proposal_id,l.survey_tx_hash,l.survey_index FROM cip179_action_links l JOIN refs r USING(survey_tx_hash,survey_index) WHERE l.valid
  UNION
  SELECT pin.proposal_id,pin.survey_tx_hash,pin.survey_index FROM voting_center_survey_pin pin JOIN refs r USING(survey_tx_hash,survey_index)
  UNION
  SELECT d.proposal_id,d.tx_hash,d.survey_index FROM voting_center_survey_definition d
  JOIN refs r ON (r.survey_tx_hash,r.survey_index)=(d.tx_hash,d.survey_index)
)
SELECT p.id,p.tx_hash || '#' || p.cert_index AS action,p.expiration_epoch AS expiry,
  r.survey_tx_hash AS hash,r.survey_index AS index,r.slot::text AS slot,r.tx_index,r.answers
FROM action_surveys s JOIN proposals p ON p.id=s.proposal_id
JOIN responses r USING(survey_tx_hash,survey_index)
ORDER BY r.slot DESC,r.tx_index DESC,r.response_index DESC,p.id,r.survey_tx_hash,r.survey_index`;
