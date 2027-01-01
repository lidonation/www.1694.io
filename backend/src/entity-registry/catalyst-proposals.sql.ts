/** $1: entity slugs. One row for each entity whose proposals were read, with none or all of them. */
export const CATALYST_PROPOSALS_SQL = `
  SELECT r.entity_slug AS slug,r.read_at,COALESCE(jsonb_agg(jsonb_build_object(
      'id',p.id,'title',p.title,'status',p.status,'funding_status',p.funding_status,
      'amount_requested',p.amount_requested,'amount_received',p.amount_received,
      'currency',p.currency,'link',p.link,'slug',p.slug,
      'fund',jsonb_build_object('title',p.fund),
      'campaign',jsonb_build_object('title',p.campaign)
    ) ORDER BY p.id) FILTER (WHERE p.id IS NOT NULL),'[]'::jsonb) AS rows
  FROM catalyst_entity_reads r
  LEFT JOIN catalyst_entity_proposals l ON l.entity_slug=r.entity_slug
  LEFT JOIN catalyst_proposals p ON p.id=l.proposal_id
  WHERE r.entity_slug=ANY($1::text[])
  GROUP BY r.entity_slug`;
