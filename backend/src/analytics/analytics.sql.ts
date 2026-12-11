export const TREASURY_GROUPS_SQL = `SELECT g.slug,g.record->>'name' AS name,
  COALESCE((SELECT jsonb_agg(jsonb_build_object('action',a.action_id,'url',a.source,'readAt',a.read_at::text)
    ORDER BY a.action_id,a.cycle_slug) FROM funding_cycle_actions a WHERE a.group_slug=g.slug),'[]'::jsonb) AS links
  FROM funding_groups g ORDER BY g.slug`;
