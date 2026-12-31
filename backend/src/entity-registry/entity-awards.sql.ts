/** $1 entities, $2 network: every governance action tied to each, and what the entity is there. */
export const AWARD_ACTION_TIES_SQL = `SELECT entity_id,action_ref,role FROM entity_governance_actions
  WHERE entity_id=ANY($1::text[]) AND network=$2 ORDER BY entity_id,action_ref`;

/**
 * $1 entities, $2 network: every off-chain proposal tied to each, with the stored rows it names.
 * Each round is opened once, however many proposals are tied to it. The public API's role may
 * not read every column, so they are named.
 */
export const AWARD_PROPOSAL_TIES_SQL = `WITH ties AS MATERIALIZED (
    SELECT entity_id,network,proposal_source,proposal_id FROM entity_proposals WHERE entity_id=ANY($1::text[]) AND network=$2
  ), listed AS MATERIALIZED (
    SELECT c.group_slug,r->>'id' AS id,COALESCE(r->'detail'->'legacyIds','[]'::jsonb) AS legacy_ids,
      jsonb_build_object('row',r,'cycle',c.slug,'label',c.record->>'label',
        'readAt',c.record->'proposalList'->>'readAt') AS match
    FROM funding_cycles c CROSS JOIN LATERAL jsonb_array_elements(COALESCE(c.record->'proposalList'->'rows','[]'::jsonb)) r
    WHERE c.group_slug IN (SELECT proposal_source FROM ties)
  )
  SELECT p.entity_id,p.proposal_source AS source,p.proposal_id AS id,
  EXISTS(SELECT 1 FROM entity_proposals o WHERE o.network=p.network AND o.proposal_source=p.proposal_source
    AND o.proposal_id=p.proposal_id AND o.entity_id<>p.entity_id) AS shared,
  EXISTS(SELECT 1 FROM budget_upstream_proposal u WHERE u.group_slug=p.proposal_source
    AND (u.module_proposal_id=p.proposal_id OR u.ballot_proposal_id=p.proposal_id)
    AND u.payload->>'draft' IS DISTINCT FROM 'true') AS submitted,
  COALESCE((SELECT jsonb_agg(l.match) FROM listed l WHERE l.group_slug=p.proposal_source
    AND (l.id=p.proposal_id OR l.legacy_ids ? p.proposal_id)),'[]'::jsonb) AS matches
  FROM ties p ORDER BY p.entity_id,p.proposal_source,p.proposal_id`;

/** $1 action refs: the funding round of each. One that pays for several rounds belongs to none of them. */
export const AWARD_ACTION_ROUNDS_SQL = `SELECT a.action_id,min(c.group_slug) AS "group",min(c.slug) AS cycle,min(c.record->>'label') AS label
  FROM funding_cycle_actions a JOIN funding_cycles c ON c.group_slug=a.group_slug AND c.slug=a.cycle_slug
  WHERE a.action_id=ANY($1::text[]) GROUP BY a.action_id HAVING count(*)=1`;
