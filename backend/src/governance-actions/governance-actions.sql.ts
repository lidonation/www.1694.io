/** Trusted title: a JSON string or CIP `@value` string from a matching, readable anchor. */
const READABLE_ANCHOR =
  "m.error IS NULL AND (m.anchor_check IS NULL OR m.anchor_check = 'match')";
/** A JSON string, or a CIP `@value` string, at `parent->'key'`. */
const jsonText = (parent: string, key: string) =>
  `CASE WHEN jsonb_typeof(${parent}->'${key}') = 'string' THEN ${parent}->>'${key}'
       WHEN jsonb_typeof(${parent}->'${key}'->'@value') = 'string' THEN ${parent}->'${key}'->>'@value'
  END`;
export const TITLE_SQL = `CASE WHEN ${READABLE_ANCHOR} THEN ${jsonText("m.json_metadata->'body'", 'title')} END`;
/** Joins an action reference (`<tx hash>#<index>`) to its proposal `p` and metadata `m`, as the fragments above read them. */
export const actionByRefJoin = (ref: string) =>
  `LEFT JOIN proposals p ON p.tx_hash=split_part(${ref},'#',1) AND p.cert_index=split_part(${ref},'#',2)::integer
  LEFT JOIN proposal_metadata m ON m.proposal_id=p.id`;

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
