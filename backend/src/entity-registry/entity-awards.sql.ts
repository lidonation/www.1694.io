/** $1 entity, $2 network: every governance action tied to it, and what it is there. */
export const AWARD_ACTION_TIES_SQL = `SELECT action_ref,role FROM entity_governance_actions
  WHERE entity_id=$1 AND network=$2 ORDER BY action_ref`;

/** $1 entity, $2 network: every off-chain proposal tied to it, with the stored rows it names. */
export const AWARD_PROPOSAL_TIES_SQL = `SELECT p.proposal_source AS source,p.proposal_id AS id,
  EXISTS(SELECT 1 FROM entity_proposals o WHERE o.network=p.network AND o.proposal_source=p.proposal_source
    AND o.proposal_id=p.proposal_id AND o.entity_id<>p.entity_id) AS shared,
  EXISTS(SELECT 1 FROM budget_upstream_proposal u WHERE u.group_slug=p.proposal_source
    AND (u.module_proposal_id=p.proposal_id OR u.ballot_proposal_id=p.proposal_id)
    AND u.payload->>'draft' IS DISTINCT FROM 'true') AS submitted,
  COALESCE((SELECT jsonb_agg(jsonb_build_object('row',r,'cycle',c.slug,'label',c.record->>'label',
      'readAt',c.record->'proposalList'->>'readAt'))
    FROM funding_cycles c CROSS JOIN LATERAL jsonb_array_elements(COALESCE(c.record->'proposalList'->'rows','[]'::jsonb)) r
    WHERE c.group_slug=p.proposal_source AND (r->>'id'=p.proposal_id
      OR COALESCE(r->'detail'->'legacyIds','[]'::jsonb) ? p.proposal_id)),'[]'::jsonb) AS matches
  FROM entity_proposals p WHERE p.entity_id=$1 AND p.network=$2 ORDER BY p.proposal_source,p.proposal_id`;

/** $1 action refs: the funding round of each. One that pays for several rounds belongs to none of them. */
export const AWARD_ACTION_ROUNDS_SQL = `SELECT a.action_id,min(c.group_slug) AS "group",min(c.slug) AS cycle,min(c.record->>'label') AS label
  FROM funding_cycle_actions a JOIN funding_cycles c ON c.group_slug=a.group_slug AND c.slug=a.cycle_slug
  WHERE a.action_id=ANY($1::text[]) GROUP BY a.action_id HAVING count(*)=1`;
