/** The one curated funding link of each action reference; an action with several links gets none. */
export const CURATED_LINKS_SQL = `SELECT a.action_id,
    CASE WHEN COUNT(*)=1 THEN (jsonb_agg(jsonb_build_object(
      'group',jsonb_build_object('slug',g.slug,'name',g.record->>'name'),
      'cycle',jsonb_build_object('slug',c.slug,'label',c.record->>'label'),
      'isMandate',COALESCE(c.record->>'mandateActionId'=a.action_id,false)
    )))->0 END AS link
  FROM funding_cycle_actions a
  JOIN funding_cycles c ON c.group_slug=a.group_slug AND c.slug=a.cycle_slug
  JOIN funding_groups g ON g.slug=a.group_slug
  WHERE a.action_id=ANY($1::text[])
  GROUP BY a.action_id`;
