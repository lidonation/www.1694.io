import type { DataSource } from 'typeorm';
import {
  activityDelegationAmountSql,
  activityNoteIdentitySql,
} from './activity.sql';
import { DrepTimelineEvent } from '../entities/governance/drep-timeline-event.entity';

/** Parameters: epoch start/end (UTC), epoch number. No feed filters or history-wide union. */
export function activityFiguresSql(source: DataSource): string {
  const events = source.getMetadata(DrepTimelineEvent).tableName;
  return `/* activity figures */ WITH votes AS MATERIALIZED (
    SELECT DISTINCT ON (v.voter,v.proposal_id) v.vote,v.block_time
    FROM proposal_votes v
    WHERE v.voter_role='drep' AND v.block_time IS NOT NULL
      AND v.block_time >= $1::timestamptz AND v.block_time < $2::timestamptz
    ORDER BY v.voter,v.proposal_id,v.block_time DESC,v.id DESC
  ), delegations AS MATERIALIZED (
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
      SELECT max(block_time) AS timestamp FROM votes UNION ALL
      SELECT max(timestamp) FROM delegations UNION ALL SELECT max(timestamp) FROM notes
    ) times),
    'votes',(SELECT jsonb_build_object('total',count(*),'yes',count(*) FILTER (WHERE lower(vote)='yes'),
      'no',count(*) FILTER (WHERE lower(vote)='no'),'abstain',count(*) FILTER (WHERE lower(vote)='abstain')) FROM votes),
    'delegations',(SELECT jsonb_build_object('count',count(*),'dreps',count(DISTINCT drep_id),'lovelace',COALESCE(sum(lovelace),0)::text) FROM delegations),
    'notes',(SELECT jsonb_build_object('count',count(*),'dreps',count(DISTINCT drep_id)) FROM notes)
  ) AS figures`;
}
