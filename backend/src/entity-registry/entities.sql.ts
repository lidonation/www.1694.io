/** An entity's public name, falling back to its slug; expects the entity aliased as `e`. */
export const ENTITY_NAME_SQL = `COALESCE((SELECT value#>>'{}' FROM entity_details WHERE entity_id=e.id AND field='name'),e.slug)`;

/** Only named entities that were not merged into another are listable. */
export const LISTED_ENTITIES_SQL = `SELECT e.id,e.slug,e.kind,e.status,d.value#>>'{}' AS name
  FROM entities e JOIN entity_details d ON d.entity_id=e.id AND d.field='name'
  WHERE NOT EXISTS (SELECT 1 FROM entity_merges m WHERE m.entity_id=e.id)`;

/** One snapshot for global provenance, both counts and the requested page. */
export const entitiesSql = `WITH names AS MATERIALIZED (
  ${LISTED_ENTITIES_SQL}
), filtered AS MATERIALIZED (
  SELECT * FROM names WHERE ($1::text='' OR name ILIKE $1)
    AND ($2::text IS NULL OR kind=$2)
    AND ($3::text IS NULL OR CASE WHEN $3='claimed' THEN status<>'unclaimed' ELSE status='unclaimed' END)
), paged AS (
  SELECT *,ROW_NUMBER() OVER (ORDER BY CASE $6
      WHEN 'proposals' THEN (SELECT count(*) FROM entity_governance_actions a WHERE a.entity_id=f.id)
        +(SELECT count(*) FROM entity_proposals o WHERE o.entity_id=f.id)
      WHEN 'off-chain-proposals' THEN (SELECT count(*) FROM entity_proposals o WHERE o.entity_id=f.id)
      WHEN 'received' THEN (SELECT count(*) FROM entity_governance_actions a WHERE a.entity_id=f.id AND a.role='recipient')
      WHEN 'administered' THEN (SELECT count(*) FROM entity_governance_actions a WHERE a.entity_id=f.id AND a.role='administrator')
    END * CASE $7 WHEN 'asc' THEN 1 ELSE -1 END,
    CASE WHEN $6='name' AND $7='desc' THEN lower(name) COLLATE "C" END DESC,
    lower(name) COLLATE "C",id COLLATE "C") AS position
  FROM filtered f ORDER BY position LIMIT $5 OFFSET $4
), rows AS (
  SELECT p.position,jsonb_build_object(
    'id',p.id,'slug',p.slug,'name',p.name,'kind',p.kind,'status',p.status,
    'rawLogo',(SELECT d.value FROM entity_details d WHERE d.entity_id=p.id AND d.field='logo'),
    'governanceActionsCount',(SELECT count(*) FROM entity_governance_actions a WHERE a.entity_id=p.id),
    'actionsReceivedCount',(SELECT count(*) FROM entity_governance_actions a WHERE a.entity_id=p.id AND a.role='recipient'),
    'actionsAdministeredCount',(SELECT count(*) FROM entity_governance_actions a WHERE a.entity_id=p.id AND a.role='administrator'),
    'offChainProposalsCount',(SELECT count(*) FROM entity_proposals o WHERE o.entity_id=p.id)
  ) AS record FROM paged p
), observations AS (
  SELECT recorded_on FROM entity_details d WHERE source='public_record'
    AND NOT EXISTS (SELECT 1 FROM entity_merges m WHERE m.entity_id=d.entity_id)
  UNION ALL SELECT recorded_on FROM entity_governance_actions WHERE basis='public_record'
  UNION ALL SELECT recorded_on FROM entity_proposals WHERE basis='public_record'
)
SELECT COALESCE((SELECT jsonb_agg(record ORDER BY position) FROM rows),'[]'::jsonb) AS data,
  (SELECT count(*) FROM names) AS total_entities,
  (SELECT count(*) FROM filtered) AS total_items,
  (SELECT min(recorded_on)::text FROM observations) AS read_at`;
