import { entityRecordTemplates } from './entity-record-templates';

/** $1 entity, $2 network: one page of tied action references, newest first; the gateway supplies the rest. */
export const ENTITY_ACTIONS_SQL = `WITH tied AS MATERIALIZED (
  SELECT action_ref,basis,role,recorded_on FROM entity_governance_actions WHERE entity_id=$1 AND network=$2
) SELECT (SELECT count(*)::text FROM tied) AS total,
  COALESCE((SELECT jsonb_agg(jsonb_build_object('id',t.action_ref,'basis',t.basis,'role',t.role,'recordedOn',t.recorded_on::text,
      'shared',t.role='recipient' AND EXISTS(SELECT 1 FROM entity_governance_actions o
        WHERE o.network=$2 AND o.action_ref=t.action_ref AND o.entity_id<>$1 AND o.role='recipient'))
    ORDER BY t.recorded_on DESC,t.action_ref)
    FROM (SELECT * FROM tied ORDER BY recorded_on DESC,action_ref LIMIT $3 OFFSET $4) t),'[]'::jsonb) AS data`;

// A tie must resolve to exactly one curated proposal; ambiguity is an import error, not a random match.
// A tie with no stored match is resolved by the service against the synced budget proposals.
export const ENTITY_PROPOSALS_SQL = `WITH tied AS MATERIALIZED (
  SELECT proposal_source,proposal_id,recorded_on FROM entity_proposals WHERE entity_id=$1 AND network=$2
), paged AS (
  SELECT * FROM tied ORDER BY recorded_on DESC,proposal_source,proposal_id LIMIT $3 OFFSET $4
), resolved AS (
  SELECT ep.proposal_source,ep.proposal_id,ep.recorded_on,
    ARRAY(SELECT jsonb_build_object('id',row->>'id','title',row->>'title',
      'group',jsonb_build_object('slug',g.slug,'name',g.record->>'name'),
      'cycle',jsonb_build_object('slug',c.slug,'label',c.record->>'label'),
      'steps',c.record->'steps','reachedSteps',row->'reachedSteps','readAt',c.record->'proposalList'->>'readAt','row',row-'detail')
      FROM funding_cycles c JOIN funding_groups g ON g.slug=c.group_slug,
        jsonb_array_elements(COALESCE(c.record->'proposalList'->'rows','[]'::jsonb)) row
      WHERE c.group_slug=ep.proposal_source AND (row->>'id'=ep.proposal_id OR COALESCE(row->'detail'->'legacyIds','[]'::jsonb) ? ep.proposal_id)) AS matches
  FROM paged ep
) SELECT (SELECT count(*)::text FROM tied) AS total,
  COALESCE((SELECT jsonb_agg(jsonb_build_object('source',proposal_source,'id',proposal_id,'matches',matches) ORDER BY recorded_on DESC,proposal_source,proposal_id) FROM resolved),'[]'::jsonb) AS data`;

// Only static, code-defined keys enter this SQL fragment.
const templateKeys = Object.keys(entityRecordTemplates)
  .map((key) => `'${key}'`)
  .join(',');

/** $1 entity: its Record joined with the Record of every entry merged into it, by date (spec 18 section 6.1). */
export const ENTITY_RECORD_SQL = `WITH visible AS MATERIALIZED (
  SELECT id,recorded_at,change,author,reason,params FROM entity_records
  WHERE entity_id=ANY(ARRAY(SELECT entity_joined($1))) AND (
    (params IS NULL AND change=ANY($2::text[])) OR
    (params IS NOT NULL AND change IN (${templateKeys}))
  )
) SELECT (SELECT count(*)::text FROM visible) AS total,
  COALESCE((SELECT jsonb_agg(jsonb_build_object('id',id::text,'recordedAt',recorded_at,'author',author)
    || CASE WHEN params IS NOT NULL THEN jsonb_build_object('key',change,'params',params)
      ELSE jsonb_build_object('change',change) || CASE WHEN reason IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('reason',reason) END
    END ORDER BY recorded_at DESC,id DESC)
    FROM (SELECT * FROM visible ORDER BY recorded_at DESC,id DESC LIMIT $3 OFFSET $4) page),'[]'::jsonb) AS data`;
