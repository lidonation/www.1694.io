import { ENTITY_NAME_SQL } from '../entity-registry/entities.sql';
import {
  actionByRefJoin,
  AUTHORS_SQL,
  TITLE_SQL,
  TYPE_SQL,
} from '../governance-actions/governance-actions.sql';
import { REVIEW_ENTITY_SQL } from './review-entity';

export const OPEN_TIES_SQL = "state='open'";
export const ACTION_SQL = `SELECT ${TITLE_SQL} AS title,p.tx_hash IS NOT NULL AS indexed
  FROM (SELECT $1::text AS ref) a ${actionByRefJoin('a.ref')}`;

export const PENDING_TIES_SQL = `SELECT r.id,r.action_ref AS ref,r.submitted_at AS "submittedAt",${TITLE_SQL} AS title
  FROM entity_tie_requests r ${actionByRefJoin('r.action_ref')}
  WHERE r.network=$1 AND r.entity_id=$2 AND r.${OPEN_TIES_SQL}
  ORDER BY r.submitted_at,r.id LIMIT 100`;

export const REVIEW_TIES_SQL = `WITH pending AS (
  SELECT * FROM entity_tie_requests WHERE network=$1 AND ${OPEN_TIES_SQL}
    AND ($2::uuid IS NULL OR id=$2) ORDER BY submitted_at,id LIMIT 100
) SELECT r.id,r.action_ref AS ref,r.submitted_at AS "submittedAt",${TITLE_SQL} AS title,
    ${TYPE_SQL} AS kind,p.block_time AS "actionSubmittedAt",${REVIEW_ENTITY_SQL} AS entity,
    r.statement,r.evidence_url AS "evidenceUrl",p.return_stake_address AS "returnAddress",
    EXISTS(SELECT 1 FROM entity_wallet_links x WHERE x.entity_id=r.entity_id
      AND x.network=r.network AND x.state='linked' AND x.stake_address=p.return_stake_address) AS "linkInForce",
    ${AUTHORS_SQL} AS authors,
    COALESCE(ties.items,'[]'::jsonb) AS "tiedEntities"
  FROM pending r JOIN entities e ON e.id=r.entity_id ${actionByRefJoin('r.action_ref')}
  LEFT JOIN LATERAL (SELECT jsonb_agg(jsonb_build_object('id',e.id,'slug',e.slug,'name',${ENTITY_NAME_SQL}) ORDER BY e.id) AS items
    FROM entity_governance_actions t JOIN entities e ON e.id=t.entity_id WHERE t.action_ref=r.action_ref AND t.network=r.network) ties ON true
  ORDER BY r.submitted_at,r.id`;
