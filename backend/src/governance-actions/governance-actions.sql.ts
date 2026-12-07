import {
  governanceActionTypes,
  type GovernanceActionsQuery,
} from './governance-actions.schemas';

const ordering: Record<GovernanceActionsQuery['sort'], string> = {
  newest: 'block_time DESC NULLS LAST, id ASC',
  oldest: 'block_time ASC NULLS LAST, id ASC',
  ending:
    "(status = 'voting') DESC, CASE WHEN status = 'voting' THEN expiration_epoch END ASC NULLS LAST, block_time DESC NULLS LAST, id ASC",
  withdrawal:
    "(governance_type = 'treasury_withdrawals') DESC, CASE WHEN governance_type = 'treasury_withdrawals' THEN withdrawal_total_lovelace END DESC NULLS LAST, block_time DESC NULLS LAST, id ASC",
};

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

/**
 * Values are bound; only the validated ordering and static type mapping enter SQL.
 * Metadata documents are read only to match a search and to title the returned page,
 * never for every action on an unfiltered request.
 */
export function governanceActionsSql(
  sort: GovernanceActionsQuery['sort'],
): string {
  return `WITH lifecycle AS (
    SELECT p.id, p.tx_hash, p.cert_index, p.governance_type, p.block_time,
      p.submission_epoch, p.expiration_epoch, p.ratified_epoch, p.enacted_epoch,
      p.expired_epoch, p.dropped_epoch, p.withdrawal_total_lovelace, ${STATUS_SQL} AS status
    FROM proposals p
  ), filtered AS MATERIALIZED (
    SELECT * FROM lifecycle l WHERE ($2::text = '' OR l.id ILIKE $2 OR l.tx_hash ILIKE $2
        OR EXISTS (SELECT 1 FROM proposal_metadata m WHERE m.proposal_id = l.id AND (${TITLE_SQL}) ILIKE $2))
      AND ($3::text IS NULL OR governance_type=$3) AND ($4::text IS NULL OR status=$4)
  ), paged AS (
    SELECT *, ROW_NUMBER() OVER (ORDER BY ${ordering[sort]}) AS position FROM filtered
    ORDER BY ${ordering[sort]} LIMIT $5 OFFSET $6
  ), rows AS (
    SELECT p.position, jsonb_build_object(
      'id',p.id, 'txHash',p.tx_hash, 'certIndex',p.cert_index, 'title',${TITLE_SQL},
      'type',${TYPE_SQL}, 'status',p.status,
      'statusEpoch',s.epoch, 'statusDate',CASE WHEN s.ends_epoch THEN e.end_time ELSE e.start_time END,
      'expirationEpoch',CASE WHEN p.status='voting' THEN p.expiration_epoch END,
      'expirationDate',CASE WHEN p.status='voting' THEN e.end_time END,
      'submissionEpoch',p.submission_epoch, 'submissionDate',p.block_time,
      'withdrawalTotalLovelace',CASE WHEN p.governance_type='treasury_withdrawals' THEN p.withdrawal_total_lovelace::text END,
      'group',curated.link->'group', 'cycle',curated.link->'cycle', 'isMandate',curated.link->'isMandate'
    ) AS record
    FROM paged p
    LEFT JOIN proposal_metadata m ON m.proposal_id=p.id
    -- Voting ends, and an elapsed expiry takes effect, when the expiration epoch ends;
    -- stored terminal epochs take effect when they start.
    CROSS JOIN LATERAL (SELECT CASE p.status
      WHEN 'enacted' THEN p.enacted_epoch WHEN 'ratified' THEN p.ratified_epoch
      WHEN 'expired' THEN COALESCE(p.expired_epoch,p.expiration_epoch)
      WHEN 'dropped' THEN p.dropped_epoch ELSE p.expiration_epoch END AS epoch,
      p.status='voting' OR (p.status='expired' AND p.expired_epoch IS NULL) AS ends_epoch) s
    LEFT JOIN governance_epochs e ON e.epoch_no=s.epoch
    LEFT JOIN LATERAL (
      SELECT CASE WHEN COUNT(*)=1 THEN (jsonb_agg(jsonb_build_object(
        'group',jsonb_build_object('slug',g.slug,'name',g.record->>'name'),
        'cycle',jsonb_build_object('slug',c.slug,'label',c.record->>'label'),
        'isMandate',COALESCE(c.record->>'mandateActionId'=a.action_id,false)
      )))->0 END AS link
      FROM funding_cycle_actions a
      JOIN funding_cycles c ON c.group_slug=a.group_slug AND c.slug=a.cycle_slug
      JOIN funding_groups g ON g.slug=a.group_slug
      WHERE a.action_id=p.tx_hash || '#' || p.cert_index::text
    ) curated ON true
  ) SELECT COALESCE((SELECT jsonb_agg(record ORDER BY position) FROM rows),'[]'::jsonb) AS data,
    (SELECT COUNT(*) FROM filtered) AS total_items,
    completion.finished_at AS updated_at, completion.epoch
    FROM (SELECT 1) singleton ${SYNC_COMPLETION_JOIN}`;
}
