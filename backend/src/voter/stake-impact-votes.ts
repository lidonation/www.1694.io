import { z } from 'zod';
import type { BlockfrostService } from 'src/blockfrost/blockfrost.service';
import { GatewayGovernanceUnavailable } from 'src/blockfrost/gateway-governance';
import { resolveActionId } from 'src/governance/action-id';
import { drepIdAliasKey } from 'src/governance/drep-stake.util';
import type { DrepVote } from './drep-gateway-reads';

const LIMIT = 100;
const MAX_PAGES = 200;
const count = z.number().int().nonnegative();
const event = z.object({
  vote: z.enum(['yes', 'no', 'abstain']),
  slot: count,
  epoch: count,
  block_time: z.iso.datetime({ offset: true }),
  tx_hash: z.string().regex(/^[0-9a-f]{64}$/),
  cert_index: count,
});
const pageSchema = z.object({
  data: z.array(
    event.extend({
      drep_id: z.string().startsWith('drep1'),
      proposal_id: z.string().startsWith('gov_action1'),
      replaced_vote: event.nullable(),
    }),
  ),
  pagination: z.object({
    page: count,
    limit: count,
    total: count,
    total_pages: count,
  }),
});

/** Read only latest votes matched to this address by the gateway, not DRep histories. */
export async function readStakeImpactVotes(
  chain: Pick<BlockfrostService, 'readGatewayGovernance'>,
  address: string,
): Promise<DrepVote[]> {
  const route = `stake/${address}/drep-votes`;
  const inconsistent = () =>
    new GatewayGovernanceUnavailable(route, 200, 'inconsistent_page');
  const votes: DrepVote[] = [];
  const seen = new Set<string>();
  let first:
    { total: number; slot: number; blockHeight: number | null } | undefined;
  for (let page = 1; page <= MAX_PAGES; page++) {
    const answer = await chain.readGatewayGovernance<unknown>(route, {
      page,
      limit: LIMIT,
    });
    const { data, pagination } = pageSchema.parse(answer);
    const { total } = pagination;
    first ??= { total, slot: answer.slot, blockHeight: answer.block_height };
    const pages = Math.ceil(total / LIMIT);
    if (
      pagination.page !== page ||
      pagination.limit !== LIMIT ||
      pagination.total_pages !== pages ||
      pages > MAX_PAGES ||
      total !== first.total ||
      answer.slot !== first.slot ||
      answer.block_height !== first.blockHeight ||
      data.length !== Math.min(LIMIT, total - votes.length)
    )
      throw inconsistent();
    for (const row of data) {
      const credential = drepIdAliasKey(row.drep_id);
      if (!credential.startsWith('hex:')) throw inconsistent();
      let action: string;
      try {
        action = resolveActionId(row.proposal_id);
      } catch {
        throw inconsistent();
      }
      const id = `${row.drep_id}|${action}`;
      if (seen.has(id)) throw inconsistent();
      seen.add(id);
      votes.push({
        action,
        drep_id: row.drep_id,
        chain_id: credential.slice(4),
        tx_hash: row.tx_hash,
        index: row.cert_index,
        slot: String(row.slot),
        epoch: row.epoch,
        timestamp: new Date(row.block_time).toISOString(),
        vote: row.vote,
      });
    }
    if (votes.length === total) return votes;
  }
  throw inconsistent();
}
