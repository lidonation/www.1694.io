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
 * the sum of the three filtered totals. An unknown DRep has no votes.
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
    const { record, freshness } = parseGatewayDrepVotes(payload, size);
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

  const list = async (vote: (typeof CHOICES)[number]) => {
    const first = await read(vote, 0, Math.min(LIMIT, need));
    if (!first) return null;
    const total = first.total_items;
    const want = Math.min(need, total);
    const rows = [...first.rows] as DirectImpactVote[];
    for (let page = 1; rows.length < want; page++) {
      if (page >= MAX_PAGES) throw inconsistent();
      const next = await read(
        vote,
        rows.length,
        Math.min(LIMIT, want - rows.length),
      );
      if (!next || next.total_items !== total || !next.rows.length)
        throw inconsistent();
      rows.push(...(next.rows as DirectImpactVote[]));
    }
    if (rows.length !== want) throw inconsistent();
    for (let i = 1; i < rows.length; i++)
      if (directImpactOrder(rows[i - 1], rows[i]) > 0) throw inconsistent();
    return { total, rows };
  };

  const lists = (await Promise.all(CHOICES.map(list))).filter(
    (l) => l !== null,
  );
  if (!lists.length) return { rows: [], total: 0 };
  if (lists.length !== CHOICES.length) throw inconsistent();

  const merged = lists.flatMap((l) => l.rows).sort(directImpactOrder);
  if (new Set(merged.map((row) => row.id)).size !== merged.length)
    throw inconsistent();
  return {
    rows: merged.slice(offset, need),
    total: lists.reduce((sum, l) => sum + l.total, 0),
  };
}
