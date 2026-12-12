import { ENTITY_NAME_SQL } from '../entity-registry/entities.sql';
import { REVIEW_ENTITY_SQL } from './review-entity';

export const OPEN_TIES_SQL = "state='open'";

export const PENDING_TIES_SQL = `SELECT id,action_ref AS ref,submitted_at AS "submittedAt"
  FROM entity_tie_requests
  WHERE network=$1 AND entity_id=$2 AND ${OPEN_TIES_SQL}
  ORDER BY submitted_at,id LIMIT 100`;

/** Each open request with the stake addresses its entity has linked, to match the action's return address. */
export const REVIEW_TIES_SQL = `WITH pending AS (
  SELECT * FROM entity_tie_requests WHERE network=$1 AND ${OPEN_TIES_SQL}
    AND ($2::uuid IS NULL OR id=$2) ORDER BY submitted_at,id LIMIT 100
) SELECT r.id,r.action_ref AS ref,r.submitted_at AS "submittedAt",${REVIEW_ENTITY_SQL} AS entity,
    r.statement,r.evidence_url AS "evidenceUrl",
    ARRAY(SELECT x.stake_address FROM entity_wallet_links x WHERE x.entity_id=r.entity_id
      AND x.network=r.network AND x.state='linked') AS "linkedAddresses",
    COALESCE(ties.items,'[]'::jsonb) AS "tiedEntities"
  FROM pending r JOIN entities e ON e.id=r.entity_id
  LEFT JOIN LATERAL (SELECT jsonb_agg(jsonb_build_object('id',e.id,'slug',e.slug,'name',${ENTITY_NAME_SQL}) ORDER BY e.id) AS items
    FROM entity_governance_actions t JOIN entities e ON e.id=t.entity_id WHERE t.action_ref=r.action_ref AND t.network=r.network) ties ON true
  ORDER BY r.submitted_at,r.id`;
