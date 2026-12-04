/** One snapshot for global provenance, both counts and the requested page. */
export const entitiesSql = `WITH names AS MATERIALIZED (
  SELECT e.id,e.slug,e.kind,e.status,d.value#>>'{}' AS name
  FROM entities e JOIN entity_details d ON d.entity_id=e.id AND d.field='name'
), filtered AS MATERIALIZED (
  SELECT * FROM names WHERE ($1::text='' OR name ILIKE $1)
    AND ($2::text IS NULL OR kind=$2)
    AND ($3::text IS NULL OR CASE WHEN $3='claimed' THEN status<>'unclaimed' ELSE status='unclaimed' END)
), paged AS (
  SELECT *,ROW_NUMBER() OVER (ORDER BY lower(name) COLLATE "C",id COLLATE "C") AS position
  FROM filtered ORDER BY lower(name) COLLATE "C",id COLLATE "C" LIMIT 24 OFFSET $4
), rows AS (
  SELECT p.position,jsonb_build_object(
    'id',p.id,'slug',p.slug,'name',p.name,'kind',p.kind,'status',p.status,
    'rawLogo',(SELECT d.value FROM entity_details d WHERE d.entity_id=p.id AND d.field='logo'),
    'governanceActionsCount',(SELECT count(*) FROM entity_governance_actions a WHERE a.entity_id=p.id),
    'offChainProposalsCount',(SELECT count(*) FROM entity_proposals o WHERE o.entity_id=p.id),
    'awarded',CASE WHEN EXISTS(SELECT 1 FROM entity_groups g WHERE g.entity_id=p.id)
      THEN jsonb_build_object('availability','group page','groups',(
        SELECT jsonb_agg(jsonb_build_object('slug',g.group_slug,'name',f.record->>'name') ORDER BY g.group_slug COLLATE "C")
        FROM entity_groups g JOIN funding_groups f ON f.slug=g.group_slug WHERE g.entity_id=p.id))
      ELSE jsonb_build_object('availability','not published','reason','entity_awarded_not_published') END
  ) AS record FROM paged p
), observations AS (
  SELECT recorded_on FROM entity_details WHERE source='public_record'
  UNION ALL SELECT recorded_on FROM entity_governance_actions WHERE basis='public_record'
  UNION ALL SELECT recorded_on FROM entity_proposals WHERE basis='public_record'
)
SELECT COALESCE((SELECT jsonb_agg(record ORDER BY position) FROM rows),'[]'::jsonb) AS data,
  (SELECT count(*) FROM entities) AS total_entities,
  (SELECT count(*) FROM filtered) AS total_items,
  (SELECT min(recorded_on)::text FROM observations) AS read_at`;
