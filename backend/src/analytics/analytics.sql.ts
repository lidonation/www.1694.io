import { ENTITY_NAME_SQL } from '../entity-registry/entities.sql';
export const TREASURY_GROUPS_SQL = `SELECT g.slug,g.record->>'name' AS name,
  COALESCE((SELECT jsonb_agg(jsonb_build_object('action',a.action_id,'url',a.source,'readAt',a.read_at::text)
    ORDER BY a.action_id,a.cycle_slug) FROM funding_cycle_actions a WHERE a.group_slug=g.slug),'[]'::jsonb) AS links
  FROM funding_groups g ORDER BY g.slug`;

/** Recipient ties only: an administrator's tie never takes a withdrawal. Merged entries are left out. */
export const TREASURY_RECIPIENTS_SQL = `SELECT t.action_ref AS action,e.slug,${ENTITY_NAME_SQL} AS name
  FROM entity_governance_actions t JOIN entities e ON e.id=t.entity_id
  WHERE t.network=$1 AND t.role='recipient'
    AND NOT EXISTS (SELECT 1 FROM entity_merges m WHERE m.entity_id=e.id)
  ORDER BY t.action_ref,e.slug`;
