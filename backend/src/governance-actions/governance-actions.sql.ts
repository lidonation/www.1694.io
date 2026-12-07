import { governanceActionTypes } from './governance-actions.schemas';

/** Trusted title: a JSON string or CIP `@value` string from a matching, readable anchor. */
const READABLE_ANCHOR =
  "m.error IS NULL AND (m.anchor_check IS NULL OR m.anchor_check = 'match')";
/** A JSON string, or a CIP `@value` string, at `parent->'key'`. */
const jsonText = (parent: string, key: string) =>
  `CASE WHEN jsonb_typeof(${parent}->'${key}') = 'string' THEN ${parent}->>'${key}'
       WHEN jsonb_typeof(${parent}->'${key}'->'@value') = 'string' THEN ${parent}->'${key}'->>'@value'
  END`;
const anchorText = (field: 'title' | 'abstract' | 'motivation' | 'rationale') =>
  `CASE WHEN ${READABLE_ANCHOR} THEN ${jsonText("m.json_metadata->'body'", field)} END`;
export const TITLE_SQL = anchorText('title');
/** Joins an action reference (`<tx hash>#<index>`) to its proposal `p` and metadata `m`, as the fragments above read them. */
export const actionByRefJoin = (ref: string) =>
  `LEFT JOIN proposals p ON p.tx_hash=split_part(${ref},'#',1) AND p.cert_index=split_part(${ref},'#',2)::integer
  LEFT JOIN proposal_metadata m ON m.proposal_id=p.id`;
/** Author names from a readable anchor's `authors`, in order; blank or non-string names are left out. */
export const AUTHORS_SQL = `COALESCE((SELECT jsonb_agg(a.name ORDER BY a.position) FROM (
    SELECT ${jsonText('author.value', 'name')} AS name,author.position
    FROM jsonb_array_elements(CASE WHEN ${READABLE_ANCHOR} AND jsonb_typeof(m.json_metadata->'authors')='array'
      THEN m.json_metadata->'authors' ELSE '[]'::jsonb END) WITH ORDINALITY AS author(value,position)
  ) a WHERE NULLIF(btrim(a.name),'') IS NOT NULL),'[]'::jsonb)`;
export const ABSTRACT_SQL = anchorText('abstract');
export const MOTIVATION_SQL = anchorText('motivation');
export const RATIONALE_SQL = anchorText('rationale');
/** Static SQL fragments only; historical reads mask lifecycle events after the epoch. */
export function governanceActionStatusSql(
  at: string,
  historical = false,
): string {
  const occurred = (column: string) =>
    historical
      ? `p.${column} IS NOT NULL AND p.${column} <= ${at}`
      : `p.${column} IS NOT NULL`;
  return `CASE
      WHEN ${occurred('enacted_epoch')} THEN 'enacted'
      WHEN ${occurred('ratified_epoch')} THEN 'ratified'
      WHEN ${occurred('expired_epoch')} THEN 'expired'
      WHEN ${occurred('dropped_epoch')} THEN 'dropped'
      WHEN p.expiration_epoch < ${at} THEN 'expired'
      ELSE 'voting' END`;
}
export const STATUS_SQL = governanceActionStatusSql('$1::integer');
export const TYPE_SQL = `CASE p.governance_type ${Object.entries(
  governanceActionTypes,
)
  .map(([publicType, stored]) => `WHEN '${stored}' THEN '${publicType}'`)
  .join(' ')} END`;
export const SYNC_COMPLETION_JOIN =
  "LEFT JOIN cardano_sync_completion completion ON completion.scope='proposals-sync:all'";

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
