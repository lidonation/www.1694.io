import type { CurrentDelegation } from 'src/common/profile-api.types';
import type {
  ImpactPeriod,
  ImpactSummary,
} from 'src/common/voter-impact.types';
import { drepAliasKey, drepIdAliasKey } from 'src/governance/drep-stake.util';
import type { GatewayAction } from 'src/governance/gateway-actions';
import type { DrepVote } from './drep-gateway-reads';
import type { DirectImpactPage, DirectImpactVote } from './direct-impact-votes';

export interface QueryPeriod extends ImpactPeriod {
  key: string;
  start_slot: string | null;
  end_slot: string | null;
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

/** Groups the ID aliases of one DRep, from the credential when it is known. */
export function eventKey(
  event: Pick<DrepVote, 'drep_id'> & { chain_id: string | null },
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

export interface ImpactMatchInput {
  periods: QueryPeriod[];
  /** Votes of every candidate DRep, each DRep's in chain order. */
  votes: DrepVote[];
  actions: Map<string, GatewayAction>;
  names: Map<string, string | null>;
  filter: string | null;
  chainEpoch: number | null;
  limit: number;
  offset: number;
}

interface Matched extends ImpactVoteRow {
  voter_key: string;
  automatic_kind: QueryPeriod['kind'] | null;
  sort_epoch: number | null;
}

const lifecycle = (a: GatewayAction) => ({
  proposal_id: a.id,
  proposal_tx_hash: a.tx_hash,
  cert_index: a.cert_index,
  governance_type: a.governance_type,
  metadata: null,
  metadata_url: a.anchor_url,
  expiration_epoch: a.expiration,
  ratified_epoch: a.ratified_epoch,
  enacted_epoch: a.enacted_epoch,
  dropped_epoch: a.dropped_epoch,
  expired_epoch: a.expired_epoch,
});

function withinPeriod(vote: DrepVote, voterKey: string, p: QueryPeriod) {
  if (p.kind !== 'drep' || !p.usable || p.start === null) return false;
  if (p.drep_id !== vote.drep_id && p.key !== voterKey) return false;
  const time = Date.parse(vote.timestamp);
  const slot = BigInt(vote.slot);
  return (
    time >= Date.parse(p.start) &&
    (p.end === null || time < Date.parse(p.end)) &&
    (p.start_slot === null || slot > BigInt(p.start_slot)) &&
    (p.end_slot === null || slot < BigInt(p.end_slot))
  );
}

/** Actions a usable automatic-option period covered at their closing epoch, or open now. */
function covered(
  a: GatewayAction,
  p: QueryPeriod,
  chainEpoch: number | null,
): number | null {
  if (p.start_epoch === null) return null;
  const boundary = a.ratified_epoch ?? a.expired_epoch ?? a.dropped_epoch;
  if (boundary !== null)
    return boundary > p.start_epoch &&
      (p.end_epoch === null || boundary <= p.end_epoch)
      ? boundary
      : null;
  return a.enacted_epoch === null &&
    p.is_current &&
    chainEpoch !== null &&
    p.start_epoch <= chainEpoch &&
    a.expiration !== null &&
    a.expiration >= chainEpoch
    ? chainEpoch
    : null;
}

const ascNullsLast = (a: string | null, b: string | null) => {
  if (a === b) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return a < b ? -1 : 1;
};
const descNullsLast = (a: number | null, b: number | null) => {
  if (a === b) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return b - a;
};
const byNewest = (a: Matched, b: Matched) =>
  descNullsLast(a.sort_epoch, b.sort_epoch) ||
  descNullsLast(
    a.block_time === null ? null : Date.parse(a.block_time),
    b.block_time === null ? null : Date.parse(b.block_time),
  ) ||
  ascNullsLast(a.proposal_id, b.proposal_id) ||
  ascNullsLast(a.voter_key, b.voter_key) ||
  ascNullsLast(a.period_id, b.period_id);

/**
 * Latest DRep votes inside the delegation periods that make them the holder's,
 * plus the actions automatic-option periods counted, newest first.
 */
export function matchImpactVotes(input: ImpactMatchInput): ImpactQueryResult {
  const { periods, actions, names, filter, chainEpoch } = input;
  const filterKey = filter ? drepIdAliasKey(filter) : null;
  const latest = new Map<string, DrepVote>();
  for (const vote of input.votes)
    latest.set(`${vote.action}|${eventKey(vote)}`, vote);

  const cast: Matched[] = [];
  for (const vote of latest.values()) {
    const action = actions.get(vote.action);
    if (!action) continue;
    const voterKey = eventKey(vote);
    for (const period of periods.filter((p) =>
      withinPeriod(vote, voterKey, p),
    )) {
      if (
        filter &&
        vote.drep_id !== filter &&
        period.drep_id !== filter &&
        voterKey !== filterKey
      )
        continue;
      cast.push({
        ...lifecycle(action),
        row_kind: 'cast',
        voter: vote.drep_id,
        counted_epoch: null,
        vote: vote.vote,
        block_time: vote.timestamp,
        vote_epoch: vote.epoch,
        tx_hash: vote.tx_hash,
        drep_id: period.drep_id,
        drep_name: period.drep_name ?? names.get(vote.drep_id) ?? null,
        period_id: period.id,
        voter_key: voterKey,
        automatic_kind: null,
        sort_epoch: vote.epoch,
      });
    }
  }

  const counted: Matched[] = [];
  if (!filter)
    for (const period of periods) {
      if (!period.usable || period.kind === 'drep') continue;
      for (const action of actions.values()) {
        const epoch = covered(action, period, chainEpoch);
        if (epoch === null) continue;
        let vote = 'counted_no';
        if (period.kind === 'always_abstain') vote = 'counted_abstain';
        else if (action.governance_type === 'no_confidence')
          vote = 'counted_yes';
        counted.push({
          ...lifecycle(action),
          row_kind: 'counted',
          voter: null,
          counted_epoch: epoch,
          vote,
          block_time: null,
          vote_epoch: null,
          tx_hash: null,
          drep_id: null,
          drep_name: null,
          period_id: period.id,
          voter_key: period.key,
          automatic_kind: period.kind,
          sort_epoch: epoch,
        });
      }
    }

  const matched = [...cast, ...counted].sort(byNewest);
  const group = (rows: Matched[], key: (row: Matched) => string) => {
    const groups = new Map<string, Matched[]>();
    for (const row of rows) {
      const list = groups.get(key(row));
      if (list) list.push(row);
      else groups.set(key(row), [row]);
    }
    return groups;
  };
  const byDrep = group(cast, (row) => row.voter_key);
  const byAutomatic = group(counted, (row) => row.automatic_kind);
  const distinct = (rows: Matched[]) =>
    new Set(rows.map((r) => r.proposal_id)).size;

  return {
    total_items: matched.length,
    actions: distinct(matched),
    by_drep: [...byDrep.entries()]
      .map(([voterKey, rows]) => ({
        voter_key: voterKey,
        drep_id: rows.map((r) => r.drep_id).sort()[0],
        drep_name:
          rows
            .map((r) => r.drep_name)
            .filter((name) => name !== null)
            .sort()
            .at(-1) ?? null,
        actions: distinct(rows),
      }))
      .sort((a, b) => ascNullsLast(a.drep_id, b.drep_id)),
    by_automatic: [...byAutomatic.entries()]
      .map(([kind, rows]) => ({
        kind: kind as ImpactSummary['byAutomatic'][number]['kind'],
        actions: distinct(rows),
      }))
      .sort((a, b) => ascNullsLast(a.kind, b.kind)),
    rows: matched
      .slice(input.offset, input.offset + input.limit)
      .map(
        ({
          voter_key: _key,
          automatic_kind: _kind,
          sort_epoch: _epoch,
          ...row
        }) => row,
      ),
  };
}

/**
 * Lifecycle and proposal text from the voting record, for an action the action
 * list does not have yet. Its `anchor_url` is the vote's rationale, not the
 * proposal's, so there is no metadata URL.
 */
const recordLifecycle = (v: DirectImpactVote) => ({
  proposal_id: v.id,
  proposal_tx_hash: v.tx_hash,
  cert_index: v.cert_index,
  governance_type: v.governance_type,
  metadata:
    v.title || v.abstract || v.proposal_rationale
      ? {
          body: {
            title: v.title,
            abstract: v.abstract,
            rationale: v.proposal_rationale,
          },
        }
      : null,
  metadata_url: null,
  expiration_epoch: v.expiration_epoch,
  ratified_epoch: v.ratified_epoch,
  enacted_epoch: v.enacted_epoch,
  dropped_epoch: v.dropped_epoch,
  expired_epoch: v.expired_epoch,
});

/**
 * Impact for a DRep read directly. The gateway already paged its latest cast
 * votes and counted them, so rows keep that order and the total is the
 * gateway's; there are no delegation periods or automatic rows.
 */
export function directImpactResult(input: {
  drepId: string;
  page: DirectImpactPage;
  actions: Map<string, GatewayAction>;
  name: string | null;
}): ImpactQueryResult {
  const { drepId, page, actions, name } = input;
  return {
    total_items: page.total,
    actions: page.total,
    by_drep: page.total
      ? [
          {
            voter_key: drepIdAliasKey(drepId),
            drep_id: drepId,
            drep_name: name,
            actions: page.total,
          },
        ]
      : [],
    by_automatic: [],
    rows: page.rows.map((vote) => {
      const action = actions.get(`${vote.tx_hash}#${vote.cert_index}`);
      return {
        ...(action ? lifecycle(action) : recordLifecycle(vote)),
        row_kind: 'cast',
        voter: drepId,
        counted_epoch: null,
        vote: vote.vote,
        block_time: new Date(vote.vote_time).toISOString(),
        vote_epoch: vote.vote_epoch,
        tx_hash: vote.vote_tx_hash,
        drep_id: drepId,
        drep_name: name,
        period_id: null,
      };
    }),
  };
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
