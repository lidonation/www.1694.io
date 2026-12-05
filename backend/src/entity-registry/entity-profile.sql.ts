import {
  TITLE_SQL,
  TYPE_SQL,
  governanceActionStatusSql,
} from '../governance-actions/governance-actions.sql';

export const ENTITY_ACTIONS_SQL = `WITH tied AS MATERIALIZED (
  SELECT * FROM entity_governance_actions WHERE entity_id=$1 AND network=$2
), paged AS (
  SELECT * FROM tied ORDER BY recorded_on DESC,action_ref LIMIT $3 OFFSET $4
), resolved AS (
  SELECT a.action_ref AS id,${TYPE_SQL} AS type,
    CASE WHEN p.id IS NOT NULL THEN ${governanceActionStatusSql('$5::integer')} END AS status,
    ${TITLE_SQL} AS title,a.basis,a.recorded_on::text AS "recordedOn"
  FROM paged a
  LEFT JOIN proposals p ON p.tx_hash=split_part(a.action_ref,'#',1) AND p.cert_index=split_part(a.action_ref,'#',2)::integer
  LEFT JOIN proposal_metadata m ON m.proposal_id=p.id
) SELECT (SELECT count(*)::text FROM tied) AS total,
  COALESCE((SELECT jsonb_agg(to_jsonb(t) ORDER BY t."recordedOn" DESC,t.id) FROM resolved t),'[]'::jsonb) AS data`;

// A tie must resolve to exactly one curated proposal; ambiguity is an import error, not a random match.
export const ENTITY_PROPOSALS_SQL = `WITH tied AS MATERIALIZED (
  SELECT * FROM entity_proposals WHERE entity_id=$1 AND network=$2
), paged AS (
  SELECT * FROM tied ORDER BY recorded_on DESC,proposal_source,proposal_id LIMIT $3 OFFSET $4
), resolved AS (
  SELECT ep.proposal_source,ep.proposal_id,ep.recorded_on,
    ARRAY(SELECT jsonb_build_object('id',row->>'id','title',row->>'title',
      'group',jsonb_build_object('slug',g.slug,'name',g.record->>'name'),
      'cycle',jsonb_build_object('slug',c.slug,'label',c.record->>'label'),
      'steps',c.record->'steps','reachedSteps',row->'reachedSteps','readAt',c.record->'proposalList'->>'readAt')
      FROM funding_cycles c JOIN funding_groups g ON g.slug=c.group_slug,
        jsonb_array_elements(COALESCE(c.record->'proposalList'->'rows','[]'::jsonb)) row
      WHERE c.group_slug=ep.proposal_source AND (row->>'id'=ep.proposal_id OR COALESCE(row->'detail'->'legacyIds','[]'::jsonb) ? ep.proposal_id)) AS matches
  FROM paged ep
) SELECT (SELECT count(*)::text FROM tied) AS total,
  COALESCE((SELECT jsonb_agg(jsonb_build_object('matches',matches) ORDER BY recorded_on DESC,proposal_source,proposal_id) FROM resolved),'[]'::jsonb) AS data`;

export const ENTITY_RECORD_SQL = `WITH visible AS MATERIALIZED (
  SELECT id,recorded_at,change,author,reason FROM entity_records
  WHERE entity_id=$1 AND change=ANY($2::text[])
) SELECT (SELECT count(*)::text FROM visible) AS total,
  COALESCE((SELECT jsonb_agg(jsonb_build_object('id',id::text,'recordedAt',recorded_at,'change',change,'author',author)
    || CASE WHEN reason IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('reason',reason) END ORDER BY recorded_at DESC,id DESC)
    FROM (SELECT * FROM visible ORDER BY recorded_at DESC,id DESC LIMIT $3 OFFSET $4) page),'[]'::jsonb) AS data`;
