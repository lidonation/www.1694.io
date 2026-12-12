import { HttpException } from '@nestjs/common';
import type { BlockfrostService } from 'src/blockfrost/blockfrost.service';
import { GatewayGovernanceUnavailable } from 'src/blockfrost/gateway-governance';
import {
  gatewayDrepVotesQuery,
  parseGatewayDrepVotes,
} from 'src/governance/gateway-drep-votes';
import type { DRepVoteRow } from 'src/governance/drep-votes';

const ROUTE = 'drep-voting-record';
const LIMIT = 100;
/** Pages read per vote choice before the answer is treated as unavailable. */
const MAX_PAGES = 200;
const CHOICES = ['yes', 'no', 'abstain'] as const;

/** A DRep's latest cast vote on one action, as its voting record lists it. */
export type DirectImpactVote = DRepVoteRow & {
  vote: (typeof CHOICES)[number];
  vote_tx_hash: string;
  vote_time: string;
  vote_epoch: number;
};

export interface DirectImpactPage {
  /** The requested slice of the DRep's latest cast votes, newest first. */
  rows: DirectImpactVote[];
  /** Actions the DRep has a latest cast vote on. */
  total: number;
}

type Chain = Pick<BlockfrostService, 'getGatewayDrepVotingData'>;
type CastOrder = Pick<DirectImpactVote, 'vote_time' | 'tx_hash' | 'cert_index'>;

/**
 * The voting record's order: vote time newest first, then action transaction
 * hash and index ascending. Each `vote=` filtered list is already in it.
 */
export function directImpactOrder(a: CastOrder, b: CastOrder): number {
  const time = Date.parse(b.vote_time) - Date.parse(a.vote_time);
  if (time) return time;
  if (a.tx_hash !== b.tx_hash) return a.tx_hash < b.tx_hash ? -1 : 1;
  return a.cert_index - b.cert_index;
}

/**
 * One page of the DRep's latest cast votes. The voting record mixes missed
 * actions into its order, so each cast choice is read as its own list, every
 * list only as deep as `offset + limit`, and the lists are merged. The total is
 * the sum of the three filtered totals; a page past it costs only the first
 * read of each list. An unknown DRep has no votes.
 */
export async function readDirectImpactPage(
  chain: Chain,
  drepId: string,
  offset: number,
  limit: number,
): Promise<DirectImpactPage> {
  const inconsistent = () =>
    new GatewayGovernanceUnavailable(ROUTE, 200, 'inconsistent_page');
  const need = offset + limit;
  let epoch: number | undefined;

  const read = async (
    vote: (typeof CHOICES)[number],
    at: number,
    size: number,
  ) => {
    let payload: unknown;
    try {
      payload = await chain.getGatewayDrepVotingData(
        ROUTE,
        gatewayDrepVotesQuery(size, at, { vote }),
        drepId,
      );
    } catch (error) {
      const cause =
        error instanceof HttpException && error.getStatus() === 503
          ? error.cause
          : null;
      if (cause instanceof GatewayGovernanceUnavailable) {
        if (cause.status === 404 && at === 0) return null;
        throw cause;
      }
      throw error;
    }
    const { record, freshness, history } = parseGatewayDrepVotes(payload, size);
    if (history === 'unverified')
      throw new GatewayGovernanceUnavailable(ROUTE, 200, 'history_unverified');
    epoch ??= freshness.epoch;
    if (freshness.epoch !== epoch) throw inconsistent();
    for (const row of record.rows)
      if (
        row.vote !== vote ||
        !row.vote_tx_hash ||
        !row.vote_time ||
        row.vote_epoch === null
      )
        throw inconsistent();
    return record;
  };

  // Totals come with the first page of each list. A page past their sum is
  // answered from those reads, without walking any list to its end.
  const firsts = await Promise.all(
    CHOICES.map((vote) => read(vote, 0, Math.min(LIMIT, need))),
  );
  if (firsts.every((first) => first === null)) return { rows: [], total: 0 };
  if (firsts.includes(null)) throw inconsistent();
  const total = firsts.reduce((sum, first) => sum + first.total_items, 0);
  if (offset >= total) return { rows: [], total };

  const list = async (vote: (typeof CHOICES)[number], i: number) => {
    const first = firsts[i];
    const want = Math.min(need, first.total_items);
    const rows = [...first.rows] as DirectImpactVote[];
    for (let page = 1; rows.length < want; page++) {
      if (page >= MAX_PAGES) throw inconsistent();
      const next = await read(
        vote,
        rows.length,
        Math.min(LIMIT, want - rows.length),
      );
      if (!next || next.total_items !== first.total_items || !next.rows.length)
        throw inconsistent();
      rows.push(...(next.rows as DirectImpactVote[]));
    }
    if (rows.length !== want) throw inconsistent();
    for (let j = 1; j < rows.length; j++)
      if (directImpactOrder(rows[j - 1], rows[j]) > 0) throw inconsistent();
    return rows;
  };

  const lists = await Promise.all(CHOICES.map(list));
  const merged = lists.flat().sort(directImpactOrder);
  if (new Set(merged.map((row) => row.id)).size !== merged.length)
    throw inconsistent();
  return { rows: merged.slice(offset, need), total };
}
