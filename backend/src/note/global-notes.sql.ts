/** Count and page share one readable snapshot; child aggregates visit only the selected cards. */
export const GLOBAL_NOTES_SQL = `
WITH RECURSIVE visible AS MATERIALIZED (:visibleQuery),
page AS MATERIALIZED (
  SELECT * FROM visible
  WHERE :cursor::int IS NULL OR
    CASE WHEN :newer::boolean THEN (published,id) > (SELECT published,id FROM visible WHERE id=:cursor::int)
    ELSE (published,id) < (SELECT published,id FROM visible WHERE id=:cursor::int) END
  ORDER BY
    CASE WHEN :newer::boolean THEN published END ASC,
    CASE WHEN :newer::boolean THEN id END ASC,
    published DESC,id DESC
  LIMIT :pageSize::int+1 OFFSET :offset::bigint
), cards AS MATERIALIZED (
  SELECT * FROM page ORDER BY
    CASE WHEN :newer::boolean THEN published END ASC,
    CASE WHEN :newer::boolean THEN id END ASC,
    published DESC,id DESC LIMIT :pageSize::int
), responses AS (
  SELECT c.id,c."parentId" AS note_id FROM comment c JOIN cards p ON p.id=c."parentId"
  WHERE c."parentEntity"='note' AND c."deletedAt" IS NULL AND p.visibility<>'myself'
  UNION
  SELECT c.id,r.note_id FROM comment c JOIN responses r ON r.id=c."parentId"
  WHERE c."parentEntity"='comment' AND c."deletedAt" IS NULL
), response_counts AS (
  SELECT note_id,COUNT(*)::int AS count FROM responses GROUP BY note_id
), reactions AS (
  SELECT r."parentId" AS note_id,r.type::text AS type,COUNT(*)::int AS count,bool_or(r.voter=:viewerStakeKey::text) AS mine
  FROM reaction r JOIN cards p ON p.id=r."parentId"
  WHERE r."parentEntity"='note' AND r."deletedAt" IS NULL AND p.visibility<>'myself'
  GROUP BY r."parentId",r.type
), reaction_kinds AS (
  SELECT unnest(ARRAY['like','thumbsup','thumbsdown','rocket']) AS kind
)
SELECT jsonb_build_object(
 'notes',COALESCE((SELECT jsonb_agg(card ORDER BY published DESC,id DESC) FROM (
  SELECT p.id,p.published,jsonb_build_object(
   'id',p.id,'title',n.title,'excerpt',left(n.content,50000),
   'createdAt',to_char(n."createdAt",'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
   'updatedAt',to_char(n."updatedAt",'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
   'editedAt',to_char(n."editedAt",'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
   'publishedAt',to_char(p.published,'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
   'sharing',p.visibility,'tags',COALESCE(to_jsonb(string_to_array(n.tag,',')),'[]'::jsonb),
   'author',jsonb_build_object('drepId',p."drepId",'voterId',identity.drep_bech32,
      'displayName',COALESCE(NULLIF(btrim(CASE
        WHEN jsonb_typeof(metadata.body->'givenName')='string' THEN metadata.body->>'givenName'
        WHEN jsonb_typeof(metadata.body->'givenName'->'@value')='string' THEN metadata.body->'givenName'->>'@value'
      END),''),identity.drep_bech32,p."drepId"::text),
      'imageUrl',CASE WHEN jsonb_typeof(metadata.body->'image'->'contentUrl')='string' THEN metadata.body->'image'->>'contentUrl' END),
   'fileCount',(SELECT COUNT(*)::int FROM attachment a
      WHERE (a."noteId"=p.id OR (a.parentid=p.id AND a.parententity='note'))
      AND a."commentId" IS NULL AND a."attachmentType"<>'link' AND a."deletedAt" IS NULL
      AND (a.legacy OR a."boundAt" IS NOT NULL)),
   'linkCount',(CASE WHEN jsonb_typeof(n.links)='array' THEN jsonb_array_length(n.links) ELSE 0 END)+(SELECT COUNT(*)::int FROM attachment a WHERE a.parentid=p.id AND a.parententity='note' AND a."attachmentType"='link' AND a."deletedAt" IS NULL),
   'reactions',(SELECT jsonb_object_agg(k.kind,COALESCE(r.count,0)) FROM reaction_kinds k LEFT JOIN reactions r ON r.note_id=p.id AND r.type=k.kind),
   'viewerReactions',COALESCE((SELECT jsonb_agg(r.type ORDER BY r.type) FROM reactions r JOIN reaction_kinds k ON k.kind=r.type WHERE r.note_id=p.id AND r.mine),'[]'::jsonb),
   'responseCount',COALESCE((SELECT count FROM response_counts WHERE note_id=p.id),0)
  ) AS card FROM cards p JOIN note n ON n.id=p.id
  LEFT JOIN LATERAL (SELECT s.drep_bech32 FROM signature s WHERE s."drepId"=p."drepId" AND NULLIF(s.drep_bech32,'') IS NOT NULL ORDER BY s.id LIMIT 1) identity ON true
  LEFT JOIN LATERAL (SELECT d.metadata->'json_metadata'->'body' AS body FROM dreps d WHERE d.drep_id=identity.drep_bech32 LIMIT 1) metadata ON true
 ) summaries),'[]'::jsonb),
 'total',(SELECT COUNT(*)::int FROM visible),
 'hasMore',(SELECT COUNT(*)>:pageSize::int FROM page),
 'nextCursor',CASE WHEN (SELECT COUNT(*) FROM page)>:pageSize::int THEN
   (SELECT id::text FROM cards ORDER BY
    CASE WHEN :newer::boolean THEN published END DESC,
    CASE WHEN :newer::boolean THEN id END DESC,
    published ASC,id ASC LIMIT 1) ELSE NULL END
) AS result
`;
