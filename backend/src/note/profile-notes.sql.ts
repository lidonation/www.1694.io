/** One statement keeps the cards, totals and figures on the same permission-filtered snapshot. */
export const PROFILE_NOTES_SQL = `
WITH RECURSIVE visible AS MATERIALIZED (:visibleQuery),
filtered AS (
  SELECT * FROM visible WHERE :sharing::text[] IS NULL OR visibility=ANY(:sharing::text[])
), page AS (
  SELECT * FROM filtered
  WHERE :cursor::int IS NULL OR ("createdAt",id) <
    (SELECT "createdAt",id FROM visible WHERE id=:cursor::int)
  ORDER BY "createdAt" DESC,id DESC LIMIT 11
), responses AS (
  SELECT c.id,c."parentId" AS note_id FROM comment c JOIN visible v ON v.id=c."parentId"
  WHERE c."parentEntity"='note' AND c."deletedAt" IS NULL
  UNION
  SELECT c.id,r.note_id FROM comment c JOIN responses r ON r.id=c."parentId"
  WHERE c."parentEntity"='comment' AND c."deletedAt" IS NULL
), response_counts AS (
  SELECT note_id,COUNT(*)::int AS count FROM responses GROUP BY note_id
), reactions AS (
  SELECT r."parentId" AS note_id,r.type::text AS type,COUNT(*)::int AS count
  FROM reaction r JOIN visible v ON v.id=r."parentId"
  WHERE r."parentEntity"='note' AND r."deletedAt" IS NULL
  GROUP BY r."parentId",r.type
), reaction_kinds AS (
  SELECT unnest(ARRAY['like','thumbsup','thumbsdown','rocket']) AS kind
), tags AS (
  SELECT v.id,v."createdAt",t.ordinality,t.tag,
    lower(btrim(regexp_replace(t.tag, '[[:space:]]+', ' ', 'g'))) COLLATE "C" AS key
  FROM visible v CROSS JOIN LATERAL unnest(string_to_array(v.tag,',')) WITH ORDINALITY t(tag,ordinality)
  WHERE btrim(regexp_replace(t.tag, '[[:space:]]+', ' ', 'g'))<>''
), top_tags AS (
  SELECT key,COUNT(DISTINCT id)::int AS count,
    (array_agg(tag ORDER BY "createdAt",id,ordinality))[1] AS tag
  FROM tags GROUP BY key ORDER BY count DESC,key LIMIT 4
), totals AS (
  SELECT (SELECT COUNT(*)::int FROM visible) AS notes,
    (SELECT COUNT(*)::int FROM responses) AS responses
), months AS (
  SELECT generate_series(
    date_trunc('month',:now::timestamptz AT TIME ZONE 'UTC')-interval '5 months',
    date_trunc('month',:now::timestamptz AT TIME ZONE 'UTC'),interval '1 month') AS month
)
SELECT jsonb_build_object(
  'notes',COALESCE((SELECT jsonb_agg(card ORDER BY created DESC,id DESC) FROM (
    SELECT p.id,p."createdAt" AS created,jsonb_build_object(
      'id',p.id,'title',p.title,
      'excerpt',left(n.content,50000),
      'createdAt',to_char(p."createdAt",'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
      'updatedAt',to_char(p."updatedAt",'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
      'editedAt',to_char(p."editedAt",'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),'sharing',p.visibility,
      'tags',COALESCE(to_jsonb(string_to_array(p.tag,',')),'[]'::jsonb),
      'fileCount',(SELECT COUNT(*)::int FROM attachment a WHERE a.parentid=p.id AND a.parententity='note' AND a."attachmentType"<>'link' AND a."deletedAt" IS NULL),
      'linkCount',(SELECT COUNT(*)::int FROM attachment a WHERE a.parentid=p.id AND a.parententity='note' AND a."attachmentType"='link' AND a."deletedAt" IS NULL),
      'reactions',(SELECT jsonb_object_agg(k.kind,COALESCE(r.count,0)) FROM reaction_kinds k LEFT JOIN reactions r ON r.note_id=p.id AND r.type=k.kind),
      'responseCount',COALESCE((SELECT count FROM response_counts WHERE note_id=p.id),0)
    ) AS card FROM page p JOIN note n ON n.id=p.id ORDER BY p."createdAt" DESC,p.id DESC LIMIT 10
  ) cards),'[]'::jsonb),
  'total',totals.notes,
  'filteredTotal',(SELECT COUNT(*)::int FROM filtered),
  'nextCursor',CASE WHEN (SELECT COUNT(*) FROM page)>10 THEN
    (SELECT p.id::text FROM page p ORDER BY p."createdAt" DESC,p.id DESC OFFSET 9 LIMIT 1) ELSE NULL END,
  'sharingCounts',CASE WHEN :owner::boolean THEN jsonb_build_object(
    'everyone',(SELECT COUNT(*)::int FROM visible WHERE visibility='everyone'),
    'delegators',(SELECT COUNT(*)::int FROM visible WHERE visibility='delegators'),
    'myself',(SELECT COUNT(*)::int FROM visible WHERE visibility='myself')) ELSE NULL END,
  'numbers',jsonb_build_object(
    'total',totals.notes,
    'months',(SELECT jsonb_agg(jsonb_build_object('month',to_char(m.month,'YYYY-MM'),'count',
      (SELECT COUNT(*)::int FROM visible v WHERE v."createdAt">=m.month AND v."createdAt"<m.month+interval '1 month')) ORDER BY m.month) FROM months m),
    'reactions',(SELECT jsonb_object_agg(k.kind,COALESCE((SELECT SUM(r.count)::int FROM reactions r WHERE r.type=k.kind),0)) FROM reaction_kinds k),
    'reactionCount',(SELECT COALESCE(SUM(r.count),0)::int FROM reactions r JOIN reaction_kinds k ON k.kind=r.type),
    'responseCount',totals.responses,
    'averageResponses',COALESCE(totals.responses::numeric/NULLIF(totals.notes,0),0),
    'notesWithResponses',(SELECT COUNT(*)::int FROM response_counts),
    'tags',COALESCE((SELECT jsonb_agg(jsonb_build_object('tag',tag,'count',count) ORDER BY count DESC,key) FROM top_tags),'[]'::jsonb)
  )
) AS result FROM totals
`;
