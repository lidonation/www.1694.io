import type { CurrentDelegation } from 'src/common/profile-api.types';
import type {
  ImpactPeriod,
  ImpactSummary,
} from 'src/common/voter-impact.types';
import { drepAliasKey, drepIdAliasKey } from 'src/governance/drep-stake.util';

export interface ImpactEvent {
  id: string;
  drep_id: string;
  drep_name: string | null;
  chain_id: string | null;
  event_type: 'delegation' | 'undelegation';
  timestamp: string | Date | null;
  epoch: number;
  slot: string;
  tx_hash: string;
}
export interface QueryPeriod extends ImpactPeriod {
  key: string;
  start_slot: string | null;
  end_slot: string | null;
}
export const IMPACT_HISTORY_SQL = `SELECT e.id::text, e.drep_id, e.event_type,
  e.timestamp, e.epoch, e.slot::text, e.tx_hash, d.hex AS chain_id,
  d.metadata->'json_metadata'->'body'->>'givenName' AS drep_name
  FROM drep_timeline_event e LEFT JOIN dreps d ON d.drep_id=e.drep_id
  WHERE e.stake_address=$1 AND e.event_type IN ('delegation','undelegation')
  ORDER BY e.timestamp ASC NULLS LAST, e.slot ASC, e.id ASC`;

function iso(value: ImpactEvent['timestamp']): string | null {
  if (value === null) return null;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toISOString() : null;
}
function chainBoundary(event: ImpactEvent) {
  return Boolean(
    iso(event.timestamp) &&
    /^\d+$/.test(event.slot) &&
    BigInt(event.slot) > 0n &&
    event.tx_hash &&
    !event.tx_hash.startsWith('synthetic') &&
    event.epoch > 0,
  );
}
export function currentImpactKey(current: CurrentDelegation): string | null {
  if (current.source === 'unavailable') return null;
  if (current.kind === 'drep' && current.drep_id)
    return drepIdAliasKey(current.drep_id);
  if (current.kind === 'always_abstain') return 'id:drep_always_abstain';
  if (current.kind === 'always_no_confidence')
    return 'id:drep_always_no_confidence';
  return null;
}

/** Groups the ID aliases of one DRep, from the stored hex when it is known. */
export function eventKey(
  event: Pick<ImpactEvent, 'drep_id' | 'chain_id'>,
): string {
  return event.chain_id
    ? drepAliasKey({ drepId: event.drep_id, hex: event.chain_id })
    : drepIdAliasKey(event.drep_id);
}

export function periodKind(id: string): ImpactPeriod['kind'] {
  if (id === 'drep_always_abstain') return 'always_abstain';
  if (id === 'drep_always_no_confidence') return 'always_no_confidence';
  return 'drep';
}

/** Periods are observations, not a reconstruction of missing certificates. */
export function buildImpactPeriods(
  events: ImpactEvent[],
  current: CurrentDelegation,
): QueryPeriod[] {
  const starts = events.filter((e) => e.event_type === 'delegation');
  return starts.map((start, index) => {
    const next = starts[index + 1];
    const key = eventKey(start);
    const from = iso(start.timestamp);
    const nextTime = next ? iso(next.timestamp) : null;
    const stopsOf = events.filter(
      (e) =>
        e.event_type === 'undelegation' &&
        (e.drep_id === start.drep_id || eventKey(e) === key),
    );
    const stops = stopsOf.filter(
      (e) =>
        chainBoundary(e) &&
        from &&
        iso(e.timestamp) >= from &&
        (!nextTime || iso(e.timestamp) <= nextTime),
    );
    const boundary = stops[0] ?? next;
    const to = boundary ? iso(boundary.timestamp) : null;
    const isCurrent = !next && !boundary && key === currentImpactKey(current);
    const unknownStop = stopsOf.some(
      (e) =>
        !chainBoundary(e) &&
        (!iso(e.timestamp) ||
          !from ||
          (iso(e.timestamp) >= from && (!to || iso(e.timestamp) <= to))),
    );
    return {
      id: start.id,
      key,
      drep_id: start.drep_id,
      drep_name: start.drep_name,
      kind: periodKind(start.drep_id),
      start: from,
      end: to,
      start_epoch: chainBoundary(start) ? start.epoch : null,
      end_epoch: boundary && chainBoundary(boundary) ? boundary.epoch : null,
      start_slot: chainBoundary(start) ? start.slot : null,
      end_slot: boundary && chainBoundary(boundary) ? boundary.slot : null,
      is_current: isCurrent,
      usable:
        chainBoundary(start) &&
        !unknownStop &&
        (boundary ? chainBoundary(boundary) && to > from : isCurrent),
    };
  });
}

// Latest aliases are collapsed before period matching, so an overwritten vote is
// not resurrected just because an older alias fits a delegation window.
export const IMPACT_VOTES_SQL = `WITH periods AS (
  SELECT * FROM JSONB_TO_RECORDSET($1::jsonb) AS x(id text,key text,drep_id text,drep_name text,
    kind text,start timestamptz,"end" timestamptz,start_slot bigint,end_slot bigint,usable boolean,
    start_epoch integer,end_epoch integer,is_current boolean)
), candidates AS (
  -- Resolve every voter ID first so proposal_votes is read through its voter index.
  SELECT $2::text AS voter WHERE $2::text IS NOT NULL
  UNION SELECT d.drep_id FROM dreps d WHERE $2::text IS NOT NULL
    AND LENGTH(d.hex)>=56 AND 'hex:'||LOWER(RIGHT(d.hex,56))=$3
  UNION SELECT x.drep_id FROM periods x WHERE $2::text IS NULL AND x.kind='drep' AND x.usable
  UNION SELECT d.drep_id FROM dreps d JOIN periods x ON x.kind='drep' AND x.usable
    AND x.key='hex:'||LOWER(RIGHT(d.hex,56))
    WHERE $2::text IS NULL AND LENGTH(d.hex)>=56
), votes AS (
  SELECT pv.*, CASE WHEN LENGTH(d.hex)>=56 THEN 'hex:'||LOWER(RIGHT(d.hex,56))
    ELSE 'id:'||pv.voter END AS voter_key,
    d.metadata->'json_metadata'->'body'->>'givenName' AS voter_name
  FROM proposal_votes pv LEFT JOIN dreps d ON d.drep_id=pv.voter
  WHERE pv.voter IN (SELECT voter FROM candidates)
    AND LOWER(pv.voter_role)='drep' AND LOWER(pv.vote) IN ('yes','no','abstain')
), latest AS (
  SELECT DISTINCT ON (proposal_id,voter_key) * FROM votes
  ORDER BY proposal_id,voter_key,block_slot DESC NULLS LAST,tx_index DESC NULLS LAST,block_time DESC NULLS LAST,id DESC
), cast_matched AS (
  SELECT v.proposal_id,v.voter,v.vote,v.tx_hash,v.block_time,v.vote_epoch,v.voter_key, x.id AS period_id, COALESCE(x.drep_id,v.voter) AS drep_id,
    COALESCE(x.drep_name,v.voter_name) AS drep_name, p.tx_hash AS proposal_tx_hash,p.cert_index,
    p.governance_type,p.expiration_epoch,p.ratified_epoch,p.enacted_epoch,p.dropped_epoch,p.expired_epoch,
    m.json_metadata AS metadata,m.url AS metadata_url,
    'cast'::text AS row_kind,NULL::text AS automatic_kind,NULL::integer AS counted_epoch,
    CASE WHEN v.block_time IS NOT NULL THEN v.vote_epoch END AS sort_epoch
  FROM latest v JOIN proposals p ON p.id=v.proposal_id
  LEFT JOIN proposal_metadata m ON m.proposal_id=p.id
  LEFT JOIN periods x ON x.kind='drep' AND x.usable AND (x.drep_id=v.voter OR x.key=v.voter_key)
    AND v.block_time >= x.start AND (x."end" IS NULL OR v.block_time < x."end")
    AND (v.block_slot IS NULL OR (v.block_slot > x.start_slot AND (x.end_slot IS NULL OR v.block_slot < x.end_slot)))
    AND (v.block_slot IS NOT NULL OR v.block_time > x.start)
  WHERE ($2::text IS NOT NULL OR (v.block_time IS NOT NULL AND x.id IS NOT NULL))
    AND ($4::text IS NULL OR v.voter=$4 OR x.drep_id=$4 OR v.voter_key=$5)
), evaluated AS (
  SELECT p.*,COALESCE(p.ratified_epoch,p.expired_epoch,p.dropped_epoch) AS boundary_epoch
  FROM proposals p WHERE $2::text IS NULL AND $4::text IS NULL
    AND EXISTS (SELECT 1 FROM periods x WHERE x.usable
      AND x.kind IN ('always_abstain','always_no_confidence'))
), counted AS (
  SELECT p.id AS proposal_id,NULL::text AS voter,
    CASE WHEN x.kind='always_abstain' THEN 'counted_abstain'
      WHEN p.governance_type='no_confidence' THEN 'counted_yes' ELSE 'counted_no' END AS vote,
    NULL::text AS tx_hash,NULL::timestamptz AS block_time,NULL::integer AS vote_epoch,
    x.key AS voter_key,x.id AS period_id,NULL::text AS drep_id,NULL::text AS drep_name,
    p.tx_hash AS proposal_tx_hash,p.cert_index,p.governance_type,p.expiration_epoch,
    p.ratified_epoch,p.enacted_epoch,p.dropped_epoch,p.expired_epoch,
    m.json_metadata AS metadata,m.url AS metadata_url,
    'counted'::text AS row_kind,x.kind AS automatic_kind,
    COALESCE(p.boundary_epoch,$8::integer) AS counted_epoch,
    COALESCE(p.boundary_epoch,$8::integer) AS sort_epoch
  FROM evaluated p JOIN periods x ON x.usable
    AND x.kind IN ('always_abstain','always_no_confidence')
    AND (
      (p.boundary_epoch > x.start_epoch AND (x.end_epoch IS NULL OR p.boundary_epoch <= x.end_epoch))
      OR (p.boundary_epoch IS NULL AND p.enacted_epoch IS NULL AND x.is_current
        AND x.start_epoch <= $8::integer AND p.expiration_epoch >= $8::integer)
    )
  LEFT JOIN proposal_metadata m ON m.proposal_id=p.id
), matched AS (
  SELECT * FROM cast_matched UNION ALL SELECT * FROM counted
), page AS (
  SELECT * FROM matched ORDER BY sort_epoch DESC NULLS LAST,block_time DESC NULLS LAST,
    proposal_id,voter_key,period_id LIMIT $6::integer OFFSET $7::bigint
)
SELECT (SELECT COUNT(*)::integer FROM matched) AS total_items,
  (SELECT COUNT(DISTINCT proposal_id)::integer FROM matched) AS actions,
  COALESCE((SELECT JSON_AGG(s ORDER BY drep_id) FROM (
    SELECT voter_key,MIN(drep_id) AS drep_id,MAX(drep_name) AS drep_name,
      COUNT(DISTINCT proposal_id)::integer AS actions FROM cast_matched GROUP BY voter_key
  ) s),'[]'::json) AS by_drep,
  COALESCE((SELECT JSON_AGG(s ORDER BY kind) FROM (
    SELECT automatic_kind AS kind,COUNT(DISTINCT proposal_id)::integer AS actions
    FROM counted GROUP BY automatic_kind
  ) s),'[]'::json) AS by_automatic,
  COALESCE((SELECT JSON_AGG(page ORDER BY sort_epoch DESC NULLS LAST,block_time DESC NULLS LAST,
    proposal_id,voter_key,period_id) FROM page),'[]'::json) AS rows`;

export interface ImpactVoteRow {
  row_kind: 'cast' | 'counted';
  voter: string | null;
  counted_epoch: number | null;
  proposal_id: string;
  proposal_tx_hash: string;
  cert_index: number;
  governance_type: string | null;
  vote: string;
  block_time: string | null;
  vote_epoch: number | null;
  tx_hash: string | null;
  drep_id: string | null;
  drep_name: string | null;
  period_id: string | null;
  metadata: Record<string, unknown> | null;
  metadata_url: string | null;
  expiration_epoch: number | null;
  ratified_epoch: number | null;
  enacted_epoch: number | null;
  dropped_epoch: number | null;
  expired_epoch: number | null;
}
export interface ImpactQueryResult {
  rows: ImpactVoteRow[];
  total_items: number;
  actions: number;
  by_drep: Array<
    Omit<ImpactSummary['byDrep'][number], 'is_current'> & { voter_key: string }
  >;
  by_automatic: Array<
    Pick<ImpactSummary['byAutomatic'][number], 'kind' | 'actions'>
  >;
}
export function mapImpactVote(row: ImpactVoteRow, periods: ImpactPeriod[]) {
  const body = row.metadata?.body;
  const text = (key: string) =>
    body && typeof body === 'object' && typeof body[key] === 'string'
      ? body[key]
      : null;
  return {
    proposal: {
      title: text('title'),
      abstract: text('abstract'),
      rationale: text('rationale'),
      type: row.governance_type,
      txHash: row.proposal_tx_hash,
    },
    gov_action_proposal_id: row.proposal_id,
    gov_action_proposal_index: row.cert_index,
    proposal_tx_hash: row.proposal_tx_hash,
    type: row.governance_type,
    governance_type: row.governance_type,
    description: { tag: row.governance_type },
    row_kind: row.row_kind,
    voter: row.voter,
    counted_epoch: row.counted_epoch,
    vote:
      row.row_kind === 'counted'
        ? row.vote
        : row.vote[0].toUpperCase() + row.vote.slice(1).toLowerCase(),
    time_voted: row.block_time ? new Date(row.block_time).toISOString() : null,
    epoch_no: row.block_time ? row.vote_epoch : null,
    vote_tx_hash: row.tx_hash,
    drep_id: row.drep_id,
    drep_name: row.drep_name,
    view: row.drep_id,
    delegation_period: periods.find((p) => p.id === row.period_id) ?? null,
    metadata: row.metadata,
    url: row.metadata_url,
    expiration_epoch: row.expiration_epoch,
    ratified_epoch: row.ratified_epoch,
    enacted_epoch: row.enacted_epoch,
    dropped_epoch: row.dropped_epoch,
    expired_epoch: row.expired_epoch,
  };
}
