import { activityNoteIdentitySql } from './activity.sql';

/**
 * Parameters: epoch start/end (UTC), epoch number, and the gateway tip time
 * the epoch's counts were read at (null before the indexed chain reaches the
 * epoch). Votes and delegations are counted by the gateway; this reads notes.
 */
export function activityFiguresSql(): string {
  return `/* activity figures */ WITH notes AS MATERIALIZED (
    SELECT n."createdAt" AS timestamp,identity.drep_id
    FROM note n
    JOIN LATERAL (
      SELECT ${activityNoteIdentitySql} AS drep_id
      FROM signature s WHERE s."drepId"=n."drepId"
        AND ${activityNoteIdentitySql} IS NOT NULL
      ORDER BY s.id LIMIT 1
    ) identity ON true
    WHERE n.visibility='everyone' AND n."deletedAt" IS NULL
      AND n."createdAt" >= $1::timestamptz AND n."createdAt" < $2::timestamptz
  ) SELECT jsonb_build_object(
    'epoch',$3::integer,
    'sourceUpdatedAt',(SELECT to_char(max(timestamp) AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') FROM (
      SELECT $4::timestamptz AS timestamp UNION ALL SELECT max(timestamp) FROM notes
    ) times),
    'notes',(SELECT jsonb_build_object('count',count(*),'dreps',count(DISTINCT drep_id)) FROM notes)
  ) AS figures`;
}
