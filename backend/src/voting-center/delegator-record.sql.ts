// A DRep vote is attributed only inside a verified period. Certificates in the
// same transaction apply before governance procedures (Conway LEDGER order).
export const RECORD_VOTES_SQL = `WITH periods AS (
  SELECT * FROM jsonb_to_recordset($2::jsonb) AS p(id text,drep text,
    start_slot bigint,start_tx integer,end_slot bigint,end_tx integer)
), actions AS (
  SELECT ref.action,g.* FROM unnest($1::text[]) ref(action)
  JOIN tx t ON t.hash=decode(split_part(ref.action,'#',1),'hex')
  JOIN gov_action_proposal g ON g.tx_id=t.id AND g.index=split_part(ref.action,'#',2)::integer
)
SELECT a.action,v.period,v.vote,v.rationale,
  (a.expiration >= $4 AND a.ratified_epoch IS NULL AND a.enacted_epoch IS NULL
    AND a.expired_epoch IS NULL AND a.dropped_epoch IS NULL) AS open
FROM actions a
LEFT JOIN LATERAL (
  SELECT p.id AS period,lower(vp.vote::text) AS vote,va.url AS rationale
  FROM voting_procedure vp
  JOIN drep_hash dh ON dh.id=vp.drep_voter JOIN periods p ON p.drep=dh.view
  JOIN tx t ON t.id=vp.tx_id JOIN block b ON b.id=t.block_id
  LEFT JOIN voting_anchor va ON va.id=vp.voting_anchor_id
  WHERE vp.gov_action_proposal_id=a.id AND vp.voter_role='DRep' AND vp.invalid IS NULL
    AND t.valid_contract IS DISTINCT FROM false AND b.slot_no <= $3
    AND (b.slot_no,t.block_index) >= (p.start_slot,p.start_tx)
    AND (p.end_slot IS NULL OR (b.slot_no,t.block_index) < (p.end_slot,p.end_tx))
  ORDER BY b.slot_no DESC,t.block_index DESC,vp.index DESC LIMIT 1
) v ON true ORDER BY a.action`;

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
