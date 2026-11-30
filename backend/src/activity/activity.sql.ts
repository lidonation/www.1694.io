import { DataSource } from 'typeorm';
import {
  timelineEventsQuery,
  timelineNotesSql,
  timelineVotesSql,
  timelineVoteReferenceSql,
  TIMELINE_NOTE_PREVIEW_SQL,
} from '../governance/timeline.queries';
import { DrepTimelineEvent } from '../entities/governance/drep-timeline-event.entity';
import {
  HOME_DELEGATION_MIN_ADA,
  ACTIVITY_EPOCH_DURATION_MS,
} from './activity.types';

/** How many rows of each source a non-head page needs on each side of its position. */
export interface ActivityWindow {
  /** Rows strictly older than the position; also counts UTC days of groups. */
  older: number;
  /** Rows strictly newer than the position; null leaves the newer side open. */
  newer: number | null;
}

const SMALL_LOVELACE = HOME_DELEGATION_MIN_ADA * 1_000_000;
// Construct the timestamp from integer seconds + microseconds, not a float.
const since = `('epoch'::timestamptz + ($4::bigint / 1000000) * interval '1 second' + ($4::bigint % 1000000) * interval '1 microsecond')`;
const utcDay = (value: string) =>
  `(date_trunc('day', ${value} AT TIME ZONE 'UTC') AT TIME ZONE 'UTC')`;
const amount = (alias: string) =>
  `(CASE WHEN ${alias}.metadata->>'total_stake' ~ '^[0-9]+$' THEN (${alias}.metadata->>'total_stake')::numeric ELSE NULL END)`;
const minimum = (alias: string) =>
  `($2::numeric IS NULL OR ${amount(alias)} >= $2::numeric)`;
const small = (alias: string) => `${amount(alias)} < ${SMALL_LOVELACE}`;

// Source predicates match the partial rollout indexes and the feed exactly.
const votePredicate = `v.voter_role = 'drep' AND v.block_time IS NOT NULL`;
const notePredicate = `n.visibility = 'everyone' AND n."deletedAt" IS NULL`;
const noteIdentity = `COALESCE(NULLIF(s."voterId",''),NULLIF(s.drep_bech32,''))`;
const delegationPredicate = (alias: string) =>
  `${alias}.event_type = 'delegation' AND ${alias}.drep_id IS NOT NULL AND ${minimum(alias)}`;

const eventsTable = (source: DataSource) =>
  source.getMetadata(DrepTimelineEvent).tableName;

function bounds(source: DataSource, position: boolean) {
  const events = eventsTable(source);
  const streams = (grouped: boolean) => [
    {
      table: 'proposal_votes v',
      column: 'v.block_time',
      where: votePredicate,
    },
    {
      table: 'note n',
      column: 'n."createdAt"',
      where: `${notePredicate} AND EXISTS (SELECT 1 FROM signature s WHERE s."drepId"=n."drepId" AND ${noteIdentity} IS NOT NULL)`,
    },
    {
      table: `${events} e`,
      column: 'e.timestamp',
      where: `${delegationPredicate('e')}${grouped ? ` AND NOT COALESCE(${small('e')},false)` : ''}`,
    },
  ];
  const side = (count: number, older: boolean, grouped: boolean) => {
    const [cmp, order, agg] = older
      ? ['<', 'DESC', 'min']
      : ['>', 'ASC', 'max'];
    const rows = streams(grouped).map(
      ({ table, column, where }) =>
        `(SELECT ${agg}(t) FROM (SELECT ${column} AS t FROM ${table} WHERE ${where}${position ? ` AND ${column} ${cmp} ${since}` : ''} ORDER BY ${column} ${order} LIMIT ${count}) b)`,
    );
    if (!grouped) return rows;
    // Walk distinct UTC days of grouped delegations through the index, one probe per day.
    const next = (from: string | null) =>
      `(SELECT e.timestamp FROM ${events} e WHERE ${delegationPredicate('e')} AND ${small('e')}${
        from === null
          ? ''
          : older
            ? ` AND e.timestamp < ${utcDay(from)}`
            : ` AND e.timestamp >= ${utcDay(from)} + interval '1 day'`
      } ORDER BY e.timestamp ${order} LIMIT 1)`;
    rows.push(`(WITH RECURSIVE days(t, n) AS (
        SELECT ${next(position ? since : null)}, 1
        UNION ALL SELECT ${next('days.t')}, days.n + 1 FROM days WHERE days.t IS NOT NULL AND days.n < ${count}
      ) SELECT ${agg}(t) FROM days)`);
    return rows;
  };
  return { side };
}

/**
 * One union over the timeline's own sources, with no network/indexer calls.
 * Head requests read only events since $4. Other requests read a time window
 * found from the indexes: enough rows per source (and whole UTC days when
 * grouping) to answer the page exactly, never the full history.
 */
export function activitySourceSql(
  source: DataSource,
  head = false,
  window?: ActivityWindow & { grouped: boolean; position: boolean },
): string {
  const delegationSince = utcDay(since);
  let windowSql = '';
  let range = (_name: string, column: string) => `${column} IS NOT NULL`;
  if (!head && window) {
    // Each source gets its own window, so a sparse source cannot widen a dense one.
    const { side } = bounds(source, window.position);
    const lows = side(window.older, true, window.grouped);
    const highs =
      window.newer === null ? null : side(window.newer, false, window.grouped);
    const anchor = window.position ? [since] : [];
    const names = ['votes', 'notes', 'events', 'days'].slice(
      0,
      window.grouped ? 4 : 3,
    );
    const columns = names.map((name, index) => {
      // Grouped delegations keep whole UTC days so every group is complete.
      const whole = name === 'days';
      const low = `LEAST(${[...anchor, lows[index]].join(',')})`;
      const high = highs
        ? `GREATEST(${[...anchor, highs[index]].join(',')})`
        : 'NULL::timestamptz';
      return `${whole ? utcDay(low) : low} AS ${name}_low,
        ${whole ? `${utcDay(high)} + interval '1 day'` : `${high} + interval '1 microsecond'`} AS ${name}_high`;
    });
    windowSql = `activity_window AS (SELECT ${columns.join(',\n')}), `;
    range = (name, column) =>
      `${column} >= (SELECT ${name}_low FROM activity_window) AND ${column} < COALESCE((SELECT ${name}_high FROM activity_window),'infinity')`;
  }
  const delegationWindow = window?.grouped
    ? `((NOT COALESCE(${small('event')},false) AND ${range('events', 'event.timestamp')}) OR (${small('event')} AND ${range('days', 'event.timestamp')}))`
    : range('events', 'event.timestamp');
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
        : delegationWindow,
    )
    .getQuery();
  return `WITH ${windowSql}votes AS (${timelineVotesSql(`${votePredicate}${head ? ` AND v.block_time >= ${since}` : ` AND ${range('votes', 'v.block_time')}`}`)}),
  notes AS (${timelineNotesSql(`${notePredicate}${head ? ` AND n."createdAt" >= ${since}` : ` AND ${range('notes', 'n."createdAt"')}`}`, false, `n.id,n."drepId",n.title,n."createdAt",${TIMELINE_NOTE_PREVIEW_SQL} AS preview`)}),
  delegations AS (${delegations}),
  raw_events AS (
    SELECT (extract(epoch FROM v.block_time) * 1000000)::bigint AS time,
      'vote'::text COLLATE "C" AS kind, v.id::text COLLATE "C" AS id, v.block_time AS timestamp,
      floor((extract(epoch FROM v.block_time)*1000 - $1::numeric)/${ACTIVITY_EPOCH_DURATION_MS})::integer AS epoch,
      v.voter AS drep_id,
      jsonb_build_object('vote',lower(v.vote),${timelineVoteReferenceSql('$8::integer')}) AS payload,
      NULL::numeric AS amount
    FROM votes v
    UNION ALL
    SELECT (extract(epoch FROM n."createdAt") * 1000000)::bigint,
      'note', n.id::text, n."createdAt", NULL::integer,
      identity.drep_id, jsonb_build_object('title',n.title,'preview',n.preview), NULL::numeric
    FROM notes n
    JOIN LATERAL (SELECT ${noteIdentity} AS drep_id
      FROM signature s WHERE s."drepId"=n."drepId"
        AND ${noteIdentity} IS NOT NULL
      ORDER BY s.id LIMIT 1) identity ON true
    UNION ALL
    SELECT (extract(epoch FROM e.timestamp) * 1000000)::bigint,
      'delegation', e.id::text, e.timestamp, e.epoch, e.drep_id,
      jsonb_build_object('stakeAddress',COALESCE(e.stake_address,e.metadata->>'stake_address')),
      ${amount('e')}
    FROM delegations e
  ), filtered AS (
    SELECT * FROM raw_events WHERE kind <> 'delegation' OR $2::numeric IS NULL OR amount >= $2::numeric
  ), groups AS (
    SELECT min(time) AS time, 'delegation_group'::text COLLATE "C" AS kind,
      to_char(timestamp AT TIME ZONE 'UTC','YYYY-MM-DD') COLLATE "C" AS id,
      min(timestamp) AS timestamp, NULL::integer AS epoch, NULL::text AS drep_id,
      jsonb_build_object('count',count(*),'day',to_char(timestamp AT TIME ZONE 'UTC','YYYY-MM-DD')) AS payload,
      sum(amount) AS amount,
      (array_agg(id ORDER BY time ASC, id COLLATE "C" ASC))[1] AS first_id
    FROM filtered WHERE kind='delegation' AND amount < ${SMALL_LOVELACE}
    GROUP BY to_char(timestamp AT TIME ZONE 'UTC','YYYY-MM-DD')
  ), feed AS (
    SELECT time,kind,id,timestamp,epoch,drep_id,payload,amount,time AS first_time,kind AS first_kind,id AS first_id
    FROM filtered WHERE NOT ($3::boolean AND kind='delegation' AND COALESCE(amount < ${SMALL_LOVELACE},false))
    UNION ALL
    SELECT time,kind,id,timestamp,epoch,drep_id,payload,amount,time,'delegation',first_id FROM groups WHERE $3::boolean
  )`;
}

/** The newest underlying event of the whole filtered feed, read through the indexes. */
export function activityLatestSql(source: DataSource): string {
  const events = eventsTable(source);
  return `SELECT * FROM (
    (SELECT (extract(epoch FROM v.block_time) * 1000000)::bigint AS time, 'vote'::text COLLATE "C" AS kind, v.id::text COLLATE "C" AS id
      FROM proposal_votes v WHERE ${votePredicate} ORDER BY v.block_time DESC, v.id::text COLLATE "C" DESC LIMIT 1)
    UNION ALL
    (SELECT (extract(epoch FROM n."createdAt") * 1000000)::bigint, 'note', n.id::text
      FROM note n WHERE ${notePredicate} AND EXISTS (SELECT 1 FROM signature s WHERE s."drepId"=n."drepId" AND ${noteIdentity} IS NOT NULL)
      ORDER BY n."createdAt" DESC, n.id::text COLLATE "C" DESC LIMIT 1)
    UNION ALL
    (SELECT (extract(epoch FROM e.timestamp) * 1000000)::bigint, 'delegation', e.id::text
      FROM ${events} e WHERE ${delegationPredicate('e')} ORDER BY e.timestamp DESC, e.id::text COLLATE "C" DESC LIMIT 1)
  ) latest ORDER BY time DESC, kind DESC, id DESC LIMIT 1`;
}

export const activityRowSql = `jsonb_build_object('time',r.time::text,'kind',r.kind,'id',r.id,
  'timestamp',to_char(r.timestamp AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
  'epoch',r.epoch,'drep',CASE WHEN r.drep_id IS NULL THEN NULL ELSE jsonb_build_object('id',r.drep_id,'name',
    COALESCE(NULLIF(d.metadata->'json_metadata'->'body'->'givenName'->>'@value',''),
      CASE WHEN jsonb_typeof(d.metadata->'json_metadata'->'body'->'givenName')='string' THEN NULLIF(d.metadata->'json_metadata'->'body'->>'givenName','') END)) END)
  || r.payload || CASE WHEN r.kind IN ('delegation','delegation_group') THEN jsonb_build_object('amountAda',CASE WHEN r.amount IS NULL THEN NULL ELSE (r.amount/1000000)::numeric(30,6)::text END) ELSE '{}'::jsonb END`;
