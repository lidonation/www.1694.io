import { z } from 'zod';
import type { BlockfrostService } from 'src/blockfrost/blockfrost.service';
import { GatewayGovernanceUnavailable } from 'src/blockfrost/gateway-governance';
import { resolveActionId } from 'src/governance/action-id';
import { mapBounded } from 'src/governance/gateway-actions';
import { credentialHex, type DrepVote } from './drep-gateway-reads';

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

type GatewayReader = Pick<BlockfrostService, 'readGatewayGovernance'>;

/** A page served at a different tip than page 1; a fresh read usually agrees. */
class TipMoved extends GatewayGovernanceUnavailable {}

/**
 * Only the latest votes the gateway matched to this address, not DRep histories.
 * The gateway does not pin a tip across pages, so a block landing mid-read
 * starts the read over once before Impact answers 503.
 */
export async function readStakeImpactVotes(
  chain: GatewayReader,
  address: string,
): Promise<DrepVote[]> {
  try {
    return await readAtOneTip(chain, address);
  } catch (error) {
    if (!(error instanceof TipMoved)) throw error;
    return readAtOneTip(chain, address);
  }
}

async function readAtOneTip(
  chain: GatewayReader,
  address: string,
): Promise<DrepVote[]> {
  const route = `stake/${address}/drep-votes`;
  const inconsistent = () =>
    new GatewayGovernanceUnavailable(route, 200, 'inconsistent_page');
  const read = async (page: number) => {
    const answer = await chain.readGatewayGovernance<unknown>(route, {
      page,
      limit: LIMIT,
    });
    return {
      ...pageSchema.parse(answer),
      tip: `${answer.slot}:${answer.block_height}`,
    };
  };
  const first = await read(1);
  const { total } = first.pagination;
  const pages = Math.ceil(total / LIMIT);
  if (pages > MAX_PAGES) throw inconsistent();
  // The total is known after page 1, so the rest are read together.
  const rest = await mapBounded(
    Array.from({ length: Math.max(pages - 1, 0) }, (_, i) => i + 2),
    read,
  );
  const votes: DrepVote[] = [];
  const seen = new Set<string>();
  for (const [i, { data, pagination, tip }] of [first, ...rest].entries()) {
    const page = i + 1;
    if (tip !== first.tip) throw new TipMoved(route, 200, 'inconsistent_page');
    if (
      pagination.page !== page ||
      pagination.limit !== LIMIT ||
      pagination.total !== total ||
      pagination.total_pages !== pages ||
      data.length !== Math.min(LIMIT, total - votes.length)
    )
      throw inconsistent();
    for (const row of data) {
      const chainId = credentialHex(row.drep_id);
      if (!chainId) throw inconsistent();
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
        chain_id: chainId,
        tx_hash: row.tx_hash,
        index: row.cert_index,
        slot: String(row.slot),
        epoch: row.epoch,
        timestamp: new Date(row.block_time).toISOString(),
        vote: row.vote,
      });
    }
  }
  return votes;
}
