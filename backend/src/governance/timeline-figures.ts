import { DRep } from '@emurgo/cardano-serialization-lib-nodejs';
import { ServiceUnavailableException } from '@nestjs/common';
import { z } from 'zod';
import type { BlockfrostService } from '../blockfrost/blockfrost.service';
import type {
  TimelineFiguresResponse,
  TimelineSummary,
} from '../common/drep-timeline.contract';
import { isVotingOption } from './drep-stake.util';
import { gatewayFailureReason } from './gateway-failure';
import { TimelineFiguresCache } from './timeline-figures-cache';

/** Six epochs, the newest being the current one, as the list and the Votes tab count them. */
export const FIGURE_EPOCHS = 6;
const PAGE = 100;
/** 5,000 cast votes per choice; a longer record fails loudly rather than undercount. */
const MAX_PAGES = 50;
/** A held answer is re-read after this, so a new vote shows within a minute. */
export const FIGURES_HOLD_MS = 60_000;
/** Offset paging has no pinned view, so a vote landing mid-walk restarts that choice. */
const RECORD_READS = 3;

class RecordChanged extends Error {
  constructor() {
    super('DRep voting record changed while it was read');
  }
}

const count = z.number().int().nonnegative();
const castRow = z.object({
  vote: z.enum(['yes', 'no', 'abstain']),
  vote_epoch: count.nullable(),
  anchor_url: z.string().nullable(),
});
const record = z.object({
  total_items: count,
  rows: z.array(castRow).max(PAGE),
});

const caches = new WeakMap<
  BlockfrostService,
  TimelineFiguresCache<TimelineFiguresResponse>
>();

/** CIP-105 key for cache identity; the gateway accepts either form. */
function figuresIdentity(id: string): string {
  try {
    const drep = DRep.from_bech32(id);
    try {
      return drep.to_bech32(false);
    } finally {
      drep.free();
    }
  } catch {
    return id;
  }
}

/** Every cast vote of one choice, from the voting record the Votes tab reads. */
async function castVotes(
  chain: BlockfrostService,
  drepId: string,
  vote: 'yes' | 'no' | 'abstain',
) {
  const rows: z.infer<typeof castRow>[] = [];
  let slot = Number.POSITIVE_INFINITY;
  let updatedAt = '';
  let total = 0;
  for (let page = 0; ; page++) {
    if (page === MAX_PAGES)
      throw new Error('DRep voting record exceeds the read bound');
    const answer = await chain.readGatewayGovernance<unknown>(
      `drep-voting-record/${drepId}`,
      { limit: PAGE, offset: page * PAGE, vote },
    );
    const data = record.parse(answer.data);
    if (data.rows.some((row) => row.vote !== vote))
      throw new Error('DRep voting record ignored its vote filter');
    if (answer.slot < slot) {
      slot = answer.slot;
      updatedAt = answer.updated_at;
    }
    if (page > 0 && data.total_items !== total) throw new RecordChanged();
    total = data.total_items;
    rows.push(...data.rows);
    if (rows.length >= total || data.rows.length < PAGE) break;
  }
  if (rows.length !== total) throw new RecordChanged();
  return { rows, slot, updatedAt };
}

async function stableCastVotes(
  chain: BlockfrostService,
  drepId: string,
  vote: 'yes' | 'no' | 'abstain',
) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await castVotes(chain, drepId, vote);
    } catch (error) {
      if (!(error instanceof RecordChanged) || attempt === RECORD_READS)
        throw error;
    }
  }
}

/**
 * DRep vote figures from the gateway's DRep voting record, the source of the
 * Votes tab, so the two never disagree. Delegation changes have no verified
 * gateway history and are reported unavailable, never as zero.
 */
export async function loadTimelineFigures(
  chain: BlockfrostService,
  network: string,
  voterId: string,
  epoch: number,
): Promise<TimelineFiguresResponse> {
  let cache = caches.get(chain);
  if (!cache) {
    cache = new TimelineFiguresCache(FIGURES_HOLD_MS);
    caches.set(chain, cache);
  }
  const canonicalDrepId = figuresIdentity(voterId);
  const fromEpoch = Math.max(0, epoch - (FIGURE_EPOCHS - 1));
  return cache.get(
    JSON.stringify([network, canonicalDrepId, epoch]),
    async () => {
      if (isVotingOption(voterId))
        return {
          summary: { delegationChanges: null },
          network,
          canonicalDrepId,
          sourceRevision: null,
          sourceUpdatedAt: null,
          epoch,
          coverage: 'unknown',
        };
      let reads: Awaited<ReturnType<typeof castVotes>>[];
      try {
        reads = await Promise.all(
          (['yes', 'no', 'abstain'] as const).map((vote) =>
            stableCastVotes(chain, voterId, vote),
          ),
        );
      } catch (error) {
        throw new ServiceUnavailableException(
          `Timeline figures are unavailable (${gatewayFailureReason(error)}).`,
        );
      }
      const [yes, no, abstain] = reads.map((read) => read.rows);
      const cast = [...yes, ...no, ...abstain];
      const summary: TimelineSummary = {
        delegationChanges: null,
        votes: {
          total: cast.length,
          yes: yes.length,
          no: no.length,
          abstain: abstain.length,
          withRationale: cast.filter((row) => row.anchor_url !== null).length,
          byEpoch: Array.from({ length: epoch - fromEpoch + 1 }, (_, i) => ({
            epoch: fromEpoch + i,
            count: cast.filter((row) => row.vote_epoch === fromEpoch + i)
              .length,
          })),
        },
      };
      const oldest = reads.reduce((a, b) => (b.slot < a.slot ? b : a));
      return {
        summary,
        network,
        canonicalDrepId,
        sourceRevision: String(oldest.slot),
        sourceUpdatedAt: new Date(oldest.updatedAt).toISOString(),
        epoch,
        coverage: 'unknown',
      };
    },
  );
}
