import { OPEN_TIES_SQL } from './action-ties.sql';
import { CLAIM_QUEUE_SQL } from '../entity-claims/entity-claims.service';
import { DETAIL_QUEUE_SQL } from '../entity-details/entity-details.service';
import {
  TITLE_SQL,
  actionByRefJoin,
} from '../governance-actions/governance-actions.sql';
import { REVIEW_ENTITY_SQL } from './review-entity';

/** What waits on entity `e`, with each queue's own filter so the look-up and the queues agree. */
const waitingSql = (network: '$1' | '$2') => `jsonb_build_object(
  'claims',(SELECT count(*)::int FROM entity_claims WHERE entity_id=e.id AND ${CLAIM_QUEUE_SQL}),
  'changes',(SELECT count(*)::int FROM entity_detail_changes WHERE entity_id=e.id AND ${DETAIL_QUEUE_SQL}),
  'ties',(SELECT count(*)::int FROM entity_tie_requests WHERE entity_id=e.id AND network=${network} AND ${OPEN_TIES_SQL}))`;

/** $1 network, $2 the escaped ILIKE pattern or '', $3 limit, $4 offset. As the directory: named entities not merged into another, by name. */
export const REVIEW_ENTITIES_SQL = `WITH named AS MATERIALIZED (
  SELECT e.id,e.slug,e.kind,e.approved_claim_count,d.value#>>'{}' AS name
  FROM entities e JOIN entity_details d ON d.entity_id=e.id AND d.field='name'
  WHERE ($2::text='' OR d.value#>>'{}' ILIKE $2)
    AND NOT EXISTS (SELECT 1 FROM entity_merges m WHERE m.entity_id=e.id)
), page AS (
  SELECT * FROM named ORDER BY lower(name) COLLATE "C",id COLLATE "C" LIMIT $3 OFFSET $4
)
SELECT (SELECT count(*)::int FROM named) AS total,
  COALESCE((SELECT jsonb_agg(jsonb_build_object(
    'entity',${REVIEW_ENTITY_SQL},
    'linksInForce',(SELECT count(*)::int FROM entity_wallet_links WHERE entity_id=e.id AND network=$1 AND state='linked'),
    'waiting',${waitingSql('$1')}
  ) ORDER BY lower(e.name) COLLATE "C",e.id COLLATE "C") FROM page e),'[]'::jsonb) AS data`;

/** $1 a current or earlier slug, or the slug of an entry merged into this one; $2 network. */
export const REVIEW_ENTITY_HEAD_SQL = `SELECT ${REVIEW_ENTITY_SQL} AS entity,e.status,${waitingSql('$2')} AS waiting
  FROM entities e WHERE e.id=entity_by_slug($1)`;

/** $1 entity, $2 network: links withdrawn or revoked, newest first. */
export const ENDED_LINKS_SQL = `SELECT x.id::text,x.stake_address AS "stakeAddress",x.action_ref AS ref,${TITLE_SQL} AS title,
    x.method,x.proved_at AS "provedAt",x.state,x.ended_by AS "endedBy",x.ended_at AS "endedAt",x.reason
  FROM entity_wallet_links x ${actionByRefJoin('x.action_ref')}
  WHERE x.entity_id=$1 AND x.network=$2 AND x.state IN ('withdrawn','revoked')
  ORDER BY x.ended_at DESC,x.id`;

/** $1 entity: each account with an approved claim, oldest first. */
export const MANAGERS_SQL = `SELECT id::text AS "claimId",name,role,decided_at AS "approvedAt"
  FROM entity_claims WHERE entity_id=$1 AND state='approved' ORDER BY decided_at,id`;

/** $1 entity, $2 network: the governance actions tied to the entity, newest first, with their basis. */
export const TIED_ACTIONS_SQL = `SELECT x.action_ref AS ref,${TITLE_SQL} AS title,x.basis,x.recorded_on::text AS "recordedOn"
  FROM entity_governance_actions x ${actionByRefJoin('x.action_ref')}
  WHERE x.entity_id=$1 AND x.network=$2
  ORDER BY x.recorded_on DESC,x.action_ref`;

/** $1 entity, $2 network: sticky unties, newest first. */
export const UNTIED_ACTIONS_SQL = `SELECT x.action_ref AS ref,${TITLE_SQL} AS title,x.untied_at AS "untiedAt",x.reason
  FROM entity_untied_actions x ${actionByRefJoin('x.action_ref')}
  WHERE x.entity_id=$1 AND x.network=$2 ORDER BY x.untied_at DESC,x.action_ref`;
