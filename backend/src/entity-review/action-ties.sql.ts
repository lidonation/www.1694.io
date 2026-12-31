import { ENTITY_NAME_SQL } from '../entity-registry/entities.sql';
import { otherHoldersSql } from '../entity-registry/entity-work.sql';
import { REVIEW_ENTITY_SQL } from './review-entity';

export const OPEN_TIES_SQL = "state='open'";

export const PENDING_TIES_SQL = `SELECT id,action_ref AS ref,submitted_at AS "submittedAt"
  FROM entity_tie_requests
  WHERE network=$1 AND entity_id=$2 AND kind='action' AND ${OPEN_TIES_SQL}
  ORDER BY submitted_at,id LIMIT 100`;

/**
 * Each open request. One about an action comes with the stake addresses its entity has linked,
 * to match the action's return address; one about work with what is on record for that work.
 */
export const REVIEW_TIES_SQL = `WITH pending AS (
  SELECT * FROM entity_tie_requests WHERE network=$1 AND ${OPEN_TIES_SQL}
    AND ($2::uuid IS NULL OR id=$2) ORDER BY submitted_at,id LIMIT 100
) SELECT r.id,r.kind,r.action_ref AS ref,r.submitted_at AS "submittedAt",${REVIEW_ENTITY_SQL} AS entity,
    r.statement,r.evidence_url AS "evidenceUrl",
    ARRAY(SELECT x.stake_address FROM entity_wallet_links x WHERE x.entity_id=r.entity_id
      AND x.network=r.network AND x.state='linked') AS "linkedAddresses",
    COALESCE(ties.items,'[]'::jsonb) AS "tiedEntities",
    CASE WHEN r.kind<>'action' THEN jsonb_build_object('kind',r.work_kind,'ref',r.work_ref,'title',r.work_title,
      'listed',EXISTS(SELECT 1 FROM entity_work_items i WHERE i.entity_id=r.entity_id AND i.kind=r.work_kind AND i.ref=r.work_ref),
      'otherEntities',COALESCE((SELECT jsonb_agg(jsonb_build_object('id',e.id,'slug',e.slug,'name',${ENTITY_NAME_SQL}) ORDER BY e.id)
        FROM entities e WHERE e.id IN ${otherHoldersSql('r.entity_id', 'r.work_kind', 'r.work_ref')}),'[]'::jsonb)) END AS work,
    CASE WHEN r.award_id IS NOT NULL THEN jsonb_build_object('awardSource',r.award_source,'awardId',r.award_id,'title',r.award_title) END AS award,
    COALESCE((SELECT jsonb_agg(jsonb_build_object('awardSource',l.award_source,'awardId',l.award_id,'status',l.status))
      FROM entity_work_links l WHERE l.entity_id=r.entity_id AND l.network=r.network AND l.kind=r.work_kind AND l.ref=r.work_ref),'[]'::jsonb) AS links
  FROM pending r JOIN entities e ON e.id=r.entity_id
  LEFT JOIN LATERAL (SELECT jsonb_agg(jsonb_build_object('id',e.id,'slug',e.slug,'name',${ENTITY_NAME_SQL}) ORDER BY e.id) AS items
    FROM entity_governance_actions t JOIN entities e ON e.id=t.entity_id WHERE t.action_ref=r.action_ref AND t.network=r.network) ties ON true
  ORDER BY r.submitted_at,r.id`;
