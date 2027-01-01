import {
  timelineNotesSql,
  timelineVoteReferenceSql,
  TIMELINE_NOTE_PREVIEW_SQL,
} from '../governance/timeline.queries';
import { epochAtSql } from '../common/epoch-calendar';
import { HOME_DELEGATION_MIN_ADA } from './activity.types';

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
const amount = (alias: string) => `${alias}.amount_lovelace`;
/** An amount the gateway does not serve yet passes the minimum rather than hiding the delegation. */
const minimum = (alias: string) =>
  `($2::numeric IS NULL OR ${amount(alias)} IS NULL OR ${amount(alias)} >= $2::numeric)`;
const small = (alias: string) => `${amount(alias)} < ${SMALL_LOVELACE}`;
/** Epoch of a timestamp from the configured anchor ($1); one expression for feed, counts and members. */
const epochAt = (column: string) => epochAtSql(column, '$1');
const delegationEpoch = (alias: string) => `${alias}.epoch`;
// Source predicates match the partial rollout indexes and the feed exactly.
const kindEnabled = (kind: string) =>
  `($9::text[] IS NULL OR '${kind}' = ANY($9::text[]))`;
/** DRep votes read from the gateway's activity events ($13): raw chain events, already filtered and windowed. */
const feedVotes = `jsonb_to_recordset($13::jsonb) AS v(id text,voter text,proposal_id text,vote text,
  epoch integer,block_time timestamptz,anchor_url text,anchor_hash text,governance_type text,title text,expiration_epoch integer,
  ratified_epoch integer,enacted_epoch integer,dropped_epoch integer,expired_epoch integer)`;
/** Vote delegations read from the gateway's activity events ($14), already filtered by DRep and windowed. */
const feedDelegations = `jsonb_to_recordset($14::jsonb) AS e(id text,drep_id text,stake_address text,
  timestamp timestamptz,epoch integer,amount_lovelace numeric)`;
// Treasury Analytics supplies a bounded recent snapshot; no payer fields enter the feed.
const feedDonations = `jsonb_to_recordset($15::jsonb) AS t(id text,timestamp timestamptz,epoch integer,lovelace text)`;
/** Frozen Ekklesia ballot entries, read from local data by the caller and already filtered by DRep. */
const feedBallots = (parameter: number) =>
  `jsonb_to_recordset($${parameter}::jsonb) AS b(id text,drep_id text,at timestamptz,ballot jsonb)`;
/** Treasury history, read by the caller, who also adds the details: contract movements and payments before governance. */
const feedTreasury = (parameter: number) =>
  `jsonb_to_recordset($${parameter}::jsonb) AS m(kind text,id text,at timestamptz)`;
const votePredicate = `v.block_time IS NOT NULL AND ${kindEnabled('va')}`;
const noteIdentity = `COALESCE(NULLIF(s."voterId",''),NULLIF(s.drep_bech32,''))`;
/** The DRep filter ($11) holds every encoding of one ID: a signature keeps the one its wallet gave. */
const isFilteredDrep = (id: string) => `${id}=ANY($11::text[])`;
const notePredicate = `n.visibility = 'everyone' AND n."deletedAt" IS NULL AND ${kindEnabled('n')} AND $10::text IS NULL AND $12::text IS NULL
  AND ($11::text[] IS NULL OR n."drepId"=ANY(ARRAY(SELECT s."drepId" FROM signature s WHERE ${isFilteredDrep(noteIdentity)})))
  AND ($11::text[] IS NULL OR ${isFilteredDrep(`(SELECT ${noteIdentity} FROM signature s WHERE s."drepId"=n."drepId" AND ${noteIdentity} IS NOT NULL ORDER BY s.id LIMIT 1)`)})`;
const delegationPredicate = (alias: string) =>
  `${alias}.drep_id IS NOT NULL AND ${minimum(alias)} AND ${kindEnabled('d')} AND $10::text IS NULL AND $12::text IS NULL`;

function noteTable(
  drepFiltered: boolean,
  predicate: string,
  order = 'DESC',
  limit?: number,
): string {
  if (!drepFiltered) return 'note n';
  return `(SELECT n.* FROM (SELECT DISTINCT s."drepId" FROM signature s WHERE ${isFilteredDrep(noteIdentity)}) actor
    CROSS JOIN LATERAL (SELECT n.* FROM note n WHERE n."drepId"=actor."drepId" AND ${predicate}
      ORDER BY n."createdAt" ${order},n.id::text COLLATE "C" ${order} ${limit === undefined ? '' : `LIMIT ${limit}`}) n) n`;
}

function bounds(position: boolean, drepFiltered: boolean) {
  const streams = (grouped: boolean) => [
    {
      table: feedVotes,
      column: 'v.block_time',
      where: votePredicate,
    },
    {
      table: 'note n',
      column: 'n."createdAt"',
      where: `${notePredicate} AND (SELECT ${noteIdentity} FROM signature s WHERE s."drepId"=n."drepId" AND ${noteIdentity} IS NOT NULL ORDER BY s.id LIMIT 1) IS NOT NULL`,
    },
    {
      table: feedDelegations,
      column: 'e.timestamp',
      where: `${delegationPredicate('e')}${grouped ? ` AND NOT COALESCE(${small('e')},false)` : ''}`,
    },
  ];
  const side = (count: number, older: boolean, grouped: boolean) => {
    const [cmp, order, agg] = older
      ? ['<', 'DESC', 'min']
      : ['>', 'ASC', 'max'];
    const rows = streams(grouped).map(({ table, column, where }) => {
      const predicate = `${where}${position ? ` AND ${column} ${cmp} ${since}` : ''}`;
      let from = table;
      if (column === 'n."createdAt"')
        from = noteTable(drepFiltered, predicate, order, count);
      return `(SELECT ${agg}(t) FROM (SELECT ${column} AS t FROM ${from} WHERE ${predicate} ORDER BY ${column} ${order} LIMIT ${count}) b)`;
    });
    if (!grouped) return rows;
    // Walk distinct UTC days of grouped delegations through the index, one probe per day.
    const next = (from: string | null) =>
      `(SELECT e.timestamp FROM ${feedDelegations} WHERE ${delegationPredicate('e')} AND ${small('e')}${
        from === null
          ? ''
          : older
            ? ` AND e.timestamp < ${utcDay(from)}`
            : ` AND e.timestamp >= ${utcDay(from)} + interval '24 hours'`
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
  head = false,
  window?: ActivityWindow & { grouped: boolean; position: boolean },
  drepFiltered = false,
  includePolls = false,
  ballotParameter: number | null = null,
  treasuryParameter: number | null = null,
): string {
  const delegationSince = utcDay(since);
  let windowSql = '';
  let range = (_name: string, column: string) => `${column} IS NOT NULL`;
  if (!head && window) {
    // Each source gets its own window, so a sparse source cannot widen a dense one.
    const { side } = bounds(window.position, drepFiltered);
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
        ${whole ? `${utcDay(high)} + interval '24 hours'` : `${high} + interval '1 microsecond'`} AS ${name}_high`;
    });
    windowSql = `activity_window AS (SELECT ${columns.join(',\n')}), `;
    range = (name, column) =>
      `${column} >= (SELECT ${name}_low FROM activity_window) AND ${column} < COALESCE((SELECT ${name}_high FROM activity_window),'infinity')`;
  }
  const delegationWindow = window?.grouped
    ? `((NOT COALESCE(${small('e')},false) AND ${range('events', 'e.timestamp')}) OR (${small('e')} AND ${range('days', 'e.timestamp')}))`
    : range('events', 'e.timestamp');
  const delegations = `SELECT e.* FROM ${feedDelegations}
    WHERE e.drep_id IS NOT NULL AND ${kindEnabled('d')} AND $10::text IS NULL AND $12::text IS NULL
      AND ${head ? `e.timestamp >= CASE WHEN $3::boolean THEN ${delegationSince} ELSE ${since} END` : delegationWindow}`;
  const noteRange = `${notePredicate}${head ? ` AND n."createdAt" >= ${since}` : ` AND ${range('notes', 'n."createdAt"')}`}`;
  const voteRange = `${votePredicate} AND ${head ? `v.block_time >= ${since}` : range('votes', 'v.block_time')}`;
  return `WITH ${windowSql}votes AS (SELECT v.* FROM ${feedVotes} WHERE ${voteRange}),
  notes AS (${timelineNotesSql(noteRange, false, `n.id,n."drepId",n.title,n."createdAt",${TIMELINE_NOTE_PREVIEW_SQL} AS preview`, noteTable(drepFiltered, noteRange))}),
  delegations AS (${delegations}),
  raw_events AS (
    SELECT (extract(epoch FROM v.block_time) * 1000000)::bigint AS time,
      'vote'::text COLLATE "C" AS kind, v.id::text COLLATE "C" AS id, v.block_time AS timestamp,
      v.epoch AS epoch,
      v.voter AS drep_id,
      jsonb_build_object('vote',lower(v.vote),${timelineVoteReferenceSql('$8::integer')}) AS payload,
      NULL::numeric AS amount
    FROM votes v
    UNION ALL
    SELECT (extract(epoch FROM n."createdAt") * 1000000)::bigint,
       'note', n.id::text, n."createdAt", ${epochAt('n."createdAt"')},
      identity.drep_id, jsonb_build_object('title',n.title,'preview',n.preview), NULL::numeric
    FROM notes n
    JOIN LATERAL (SELECT ${noteIdentity} AS drep_id
      FROM signature s WHERE s."drepId"=n."drepId"
        AND ${noteIdentity} IS NOT NULL
      ORDER BY s.id LIMIT 1) identity ON true
    UNION ALL
    SELECT (extract(epoch FROM e.timestamp) * 1000000)::bigint,
      'delegation', e.id::text, e.timestamp, ${delegationEpoch('e')}, e.drep_id,
      jsonb_build_object('stakeAddress',e.stake_address),
      ${amount('e')}
    FROM delegations e
    UNION ALL
    SELECT (extract(epoch FROM t.timestamp) * 1000000)::bigint,
      'treasury_donation', t.id, t.timestamp, t.epoch, NULL::text,
      jsonb_build_object('donationLovelace',t.lovelace), NULL::numeric
    FROM ${feedDonations} ${head ? `WHERE t.timestamp >= ${since}` : ''}
    ${
      includePolls
        ? `UNION ALL
    SELECT p.at * 1000000, p.kind, p.id, 'epoch'::timestamptz + p.at * interval '1 second',
      p.epoch, NULL::text, jsonb_build_object('poll',p.poll), NULL::numeric
    FROM jsonb_to_recordset($16::jsonb) AS p(kind text,id text,at bigint,epoch integer,poll jsonb)`
        : ''
    }
    ${
      ballotParameter === null
        ? ''
        : `UNION ALL
    SELECT (extract(epoch FROM b.at) * 1000000)::bigint, 'budget_ballot_vote', b.id, b.at,
      ${epochAt('b.at')}, b.drep_id, jsonb_build_object('ballot',b.ballot), NULL::numeric
    FROM ${feedBallots(ballotParameter)}`
    }
    ${
      treasuryParameter === null
        ? ''
        : `UNION ALL
    SELECT (extract(epoch FROM m.at) * 1000000)::bigint, m.kind, m.id, m.at,
      ${epochAt('m.at')}, NULL::text, '{}'::jsonb, NULL::numeric
    FROM ${feedTreasury(treasuryParameter)}`
    }
  ), filtered AS (
    SELECT * FROM raw_events WHERE kind <> 'delegation' OR $2::numeric IS NULL OR amount IS NULL OR amount >= $2::numeric
  ), groups AS (
    SELECT min(time) AS time, 'delegation_group'::text COLLATE "C" AS kind,
      to_char(timestamp AT TIME ZONE 'UTC','YYYY-MM-DD') COLLATE "C" AS id,
      min(timestamp) AS timestamp, (array_agg(epoch ORDER BY time ASC,id COLLATE "C" ASC))[1] AS epoch, NULL::text AS drep_id,
      jsonb_build_object('count',count(*),'drepCount',count(DISTINCT drep_id),'day',to_char(timestamp AT TIME ZONE 'UTC','YYYY-MM-DD')) AS payload,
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
export function activityLatestSql(
  drepFiltered = false,
  includePolls = false,
  ballotParameter: number | null = null,
  treasuryParameter: number | null = null,
): string {
  return `SELECT * FROM (
    (SELECT (extract(epoch FROM v.block_time) * 1000000)::bigint AS time, 'vote'::text COLLATE "C" AS kind, v.id::text COLLATE "C" AS id
      FROM ${feedVotes} WHERE ${votePredicate} ORDER BY v.block_time DESC, v.id::text COLLATE "C" DESC LIMIT 1)
    UNION ALL
    (SELECT (extract(epoch FROM n."createdAt") * 1000000)::bigint, 'note', n.id::text
      FROM ${noteTable(drepFiltered, notePredicate, 'DESC', 1)} WHERE ${notePredicate} AND (SELECT ${noteIdentity} FROM signature s WHERE s."drepId"=n."drepId" AND ${noteIdentity} IS NOT NULL ORDER BY s.id LIMIT 1) IS NOT NULL
      ORDER BY n."createdAt" DESC, n.id::text COLLATE "C" DESC LIMIT 1)
    UNION ALL
    (SELECT (extract(epoch FROM e.timestamp) * 1000000)::bigint, 'delegation', e.id::text
      FROM ${feedDelegations} WHERE ${delegationPredicate('e')} ORDER BY e.timestamp DESC, e.id::text COLLATE "C" DESC LIMIT 1)
    UNION ALL
    (SELECT (extract(epoch FROM t.timestamp) * 1000000)::bigint, 'treasury_donation', t.id
      FROM ${feedDonations} ORDER BY t.timestamp DESC, t.id COLLATE "C" DESC LIMIT 1)
    ${
      includePolls
        ? `UNION ALL
    (SELECT at * 1000000, kind, id FROM jsonb_to_recordset($17::jsonb) AS p(kind text,id text,at bigint))`
        : ''
    }
    ${
      ballotParameter === null
        ? ''
        : `UNION ALL
    (SELECT (extract(epoch FROM b.at) * 1000000)::bigint, 'budget_ballot_vote', b.id FROM ${feedBallots(ballotParameter)})`
    }
    ${
      treasuryParameter === null
        ? ''
        : `UNION ALL
    (SELECT (extract(epoch FROM m.at) * 1000000)::bigint, m.kind, m.id FROM ${feedTreasury(treasuryParameter)})`
    }
  ) latest ORDER BY time DESC, kind DESC, id DESC LIMIT 1`;
}

export const activityRowSql = `jsonb_build_object('time',r.time::text,'kind',r.kind,'id',r.id,
  'timestamp',to_char(r.timestamp AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
  'epoch',r.epoch,'drep',CASE WHEN r.drep_id IS NULL THEN NULL ELSE jsonb_build_object('id',r.drep_id,'name',NULL::text) END)
  || r.payload || CASE WHEN r.kind IN ('delegation','delegation_group') THEN jsonb_build_object('amountAda',CASE WHEN r.amount IS NULL THEN NULL ELSE (r.amount/1000000)::numeric(30,6)::text END) ELSE '{}'::jsonb END`;

/**
 * Parameters 1..12 match the feed; 13 is the epoch-number array. Notes only:
 * votes and delegations are counted by the gateway, by the caller.
 */
export function activityEpochCountSql(): string {
  const epoch = 'requested.epoch';
  const epochStart = `('epoch'::timestamptz + ((($1::numeric[])[1] + ${epoch}::numeric * ($1::numeric[])[2])/1000) * interval '1 second')`;
  const epochEnd = `(${epochStart} + (($1::numeric[])[2]/1000) * interval '1 second')`;
  return `/* activity epoch summaries */ WITH parameter_types AS (SELECT $2::numeric,$3::boolean,$4::bigint,$5::text,$6::text,$7::integer,$8::integer)
    SELECT requested.epoch, (SELECT count(*) FROM note n WHERE ${notePredicate} AND n."createdAt">=${epochStart} AND n."createdAt"<${epochEnd}
      AND EXISTS (SELECT 1 FROM signature s WHERE s."drepId"=n."drepId" AND ${noteIdentity} IS NOT NULL))::text AS count
    FROM unnest($13::integer[]) requested(epoch)`;
}

/** A UTC day is always bounded; parameters 1..12 match the feed, 13 is the day, 14 its delegations. */
export function activityGroupMembersSql(): string {
  return `WITH parameter_types AS (SELECT $1::numeric[],$3::boolean,$5::text,$8::integer,$11::text[]) SELECT e.id::text AS id, (extract(epoch FROM e.timestamp)*1000000)::bigint::text AS time,
    'delegation' AS kind, to_char(e.timestamp AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS timestamp,
    ${delegationEpoch('e')} AS epoch,
    jsonb_build_object('id',e.drep_id,'name',NULL::text) AS drep,
    e.stake_address AS "stakeAddress",
    (${amount('e')}/1000000)::numeric(30,6)::text AS "amountAda"
    FROM ${feedDelegations}
    WHERE ${delegationPredicate('e')} AND ${small('e')}
      AND e.timestamp >= $13::date::timestamp AT TIME ZONE 'UTC' AND e.timestamp < ($13::date + 1)::timestamp AT TIME ZONE 'UTC'
      AND ($4::bigint IS NULL OR (e.timestamp,e.id::text COLLATE "C") < (${since},$6::text COLLATE "C"))
    ORDER BY e.timestamp DESC,e.id::text COLLATE "C" DESC LIMIT ($7+1)`;
}

export { noteIdentity as activityNoteIdentitySql };
