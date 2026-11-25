import { DataSource } from 'typeorm';
import {
  timelineEventsQuery,
  timelineNotesSql,
  timelineVotesSql,
} from '../governance/timeline.queries';
import { HOME_DELEGATION_MIN_ADA } from './activity.types';

/** One union over the timeline's own sources, with no network/indexer calls. */
export function activitySourceSql(source: DataSource, head = false): string {
  // Construct the timestamp from integer seconds + microseconds, not a float.
  const since = `('epoch'::timestamptz + ($4::bigint / 1000000) * interval '1 second' + ($4::bigint % 1000000) * interval '1 microsecond')`;
  const delegationSince = `(date_trunc('day', ${since} AT TIME ZONE 'UTC') AT TIME ZONE 'UTC')`;
  const delegations = timelineEventsQuery(source)
    .select('event.id', 'id')
    .addSelect('event.timestamp', 'timestamp')
    .addSelect('event.epoch', 'epoch')
    .addSelect('event.drepId', 'drep_id')
    .addSelect('event.stakeAddress', 'stake_address')
    .addSelect('event.metadata', 'metadata')
    .where("event.eventType = 'delegation'")
    .andWhere('event.drepId IS NOT NULL')
    .andWhere(
      head
        ? `event.timestamp >= CASE WHEN $3::boolean THEN ${delegationSince} ELSE ${since} END`
        : 'true',
    )
    .getQuery();
  return `WITH votes AS (${timelineVotesSql(`v.voter_role = 'drep' AND v.block_time IS NOT NULL${head ? ` AND v.block_time >= ${since}` : ''}`)}),
  notes AS (${timelineNotesSql(`n.visibility = 'everyone' AND n."deletedAt" IS NULL${head ? ` AND n."createdAt" >= ${since}` : ''}`)}),
  delegations AS (${delegations}),
  raw_events AS (
    SELECT (extract(epoch FROM v.block_time) * 1000000)::bigint AS time,
      'vote'::text COLLATE "C" AS kind, v.id::text COLLATE "C" AS id, v.block_time AS timestamp,
      floor((extract(epoch FROM v.block_time)*1000 - $1::numeric)/432000000)::integer AS epoch,
      v.voter AS drep_id,
      jsonb_build_object('vote',lower(v.vote),'action',jsonb_build_object('id',v.proposal_id,'title',v.title,'type',v.governance_type)) AS payload,
      NULL::numeric AS amount
    FROM votes v
    UNION ALL
    SELECT (extract(epoch FROM n."createdAt") * 1000000)::bigint,
      'note', n.id::text, n."createdAt", NULL::integer,
      identity.drep_id, jsonb_build_object('title',n.title), NULL::numeric
    FROM (SELECT DISTINCT ON (id) * FROM notes ORDER BY id) n
    JOIN LATERAL (SELECT COALESCE(NULLIF(s."voterId",''),NULLIF(s.drep_bech32,'')) AS drep_id
      FROM signature s WHERE s."drepId"=n."drepId"
        AND COALESCE(NULLIF(s."voterId",''),NULLIF(s.drep_bech32,'')) IS NOT NULL
      ORDER BY s.id LIMIT 1) identity ON true
    UNION ALL
    SELECT (extract(epoch FROM e.timestamp) * 1000000)::bigint,
      'delegation', e.id::text, e.timestamp, e.epoch, e.drep_id,
      jsonb_build_object('stakeAddress',COALESCE(e.stake_address,e.metadata->>'stake_address')),
      CASE WHEN e.metadata->>'total_stake' ~ '^[0-9]+$' THEN (e.metadata->>'total_stake')::numeric ELSE NULL END
    FROM delegations e
  ), filtered AS (
    SELECT * FROM raw_events WHERE kind <> 'delegation' OR $2::numeric IS NULL OR amount >= $2::numeric
  ), groups AS (
    SELECT min(time) AS time, 'delegation_group'::text COLLATE "C" AS kind,
      to_char(timestamp AT TIME ZONE 'UTC','YYYY-MM-DD') COLLATE "C" AS id,
      min(timestamp) AS timestamp, NULL::integer AS epoch, NULL::text AS drep_id,
      jsonb_build_object('count',count(*),'day',to_char(timestamp AT TIME ZONE 'UTC','YYYY-MM-DD')) AS payload,
      sum(amount) AS amount,
      (array_agg(id ORDER BY time ASC, id COLLATE "C" ASC))[1] AS first_id,
      max(time) AS last_time, (array_agg(id ORDER BY time DESC, id COLLATE "C" DESC))[1] AS last_id
    FROM filtered WHERE kind='delegation' AND amount < ${HOME_DELEGATION_MIN_ADA * 1_000_000}
    GROUP BY to_char(timestamp AT TIME ZONE 'UTC','YYYY-MM-DD')
  ), feed AS (
    SELECT time,kind,id,timestamp,epoch,drep_id,payload,amount,time AS first_time,kind AS first_kind,id AS first_id,time AS last_time,kind AS last_kind,id AS last_id
    FROM filtered WHERE NOT ($3::boolean AND kind='delegation' AND COALESCE(amount < ${HOME_DELEGATION_MIN_ADA * 1_000_000},false))
    UNION ALL
    SELECT time,kind,id,timestamp,epoch,drep_id,payload,amount,time,'delegation',first_id,last_time,'delegation',last_id FROM groups WHERE $3::boolean
  )`;
}

export const activityRowSql = `jsonb_build_object('time',r.time::text,'kind',r.kind,'id',r.id,
  'timestamp',to_char(r.timestamp AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
  'epoch',r.epoch,'drep',CASE WHEN r.drep_id IS NULL THEN NULL ELSE jsonb_build_object('id',r.drep_id,'name',
    COALESCE(NULLIF(d.metadata->'json_metadata'->'body'->'givenName'->>'@value',''),
      CASE WHEN jsonb_typeof(d.metadata->'json_metadata'->'body'->'givenName')='string' THEN NULLIF(d.metadata->'json_metadata'->'body'->>'givenName','') END)) END)
  || r.payload || CASE WHEN r.kind IN ('delegation','delegation_group') THEN jsonb_build_object('amountAda',CASE WHEN r.amount IS NULL THEN NULL ELSE (r.amount/1000000)::numeric(30,6)::text END) ELSE '{}'::jsonb END`;
