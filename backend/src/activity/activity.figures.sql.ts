import type { DataSource } from 'typeorm';
import {
  activityDelegationAmountSql,
  activityNoteIdentitySql,
} from './activity.sql';
import { DrepTimelineEvent } from '../entities/governance/drep-timeline-event.entity';

/**
 * Parameters: epoch start/end (UTC), epoch number, and the gateway tip time
 * the epoch's vote count was read at (null before the indexed chain reaches
 * the epoch). Votes are counted by the gateway; this reads delegations and
 * notes. No feed filters or history-wide union.
 */
export function activityFiguresSql(source: DataSource): string {
  const events = source.getMetadata(DrepTimelineEvent).tableName;
  return `/* activity figures */ WITH delegations AS MATERIALIZED (
    SELECT e.drep_id,e.timestamp,
      ${activityDelegationAmountSql('e')} AS lovelace
    FROM ${events} e
    WHERE e.event_type='delegation' AND e.drep_id IS NOT NULL
      AND (e.epoch=$3::integer OR (e.epoch IS NULL AND e.timestamp >= $1::timestamptz AND e.timestamp < $2::timestamptz))
  ), notes AS MATERIALIZED (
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
      SELECT $4::timestamptz AS timestamp UNION ALL
      SELECT max(timestamp) FROM delegations UNION ALL SELECT max(timestamp) FROM notes
    ) times),
    'delegations',(SELECT jsonb_build_object('count',count(*),'dreps',count(DISTINCT drep_id),'lovelace',COALESCE(sum(lovelace),0)::text) FROM delegations),
    'notes',(SELECT jsonb_build_object('count',count(*),'dreps',count(DISTINCT drep_id)) FROM notes)
  ) AS figures`;
}
