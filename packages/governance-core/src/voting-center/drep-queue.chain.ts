import { DRep } from '@emurgo/cardano-serialization-lib-nodejs';
import { Logger, ServiceUnavailableException } from '@nestjs/common';
import { z } from 'zod';
import type { BlockfrostService } from '../../blockfrost/blockfrost.service';
import { gatewayDrepNames } from '../drep/gateway-drep-names';
import { gatewayDrepProfile } from '../drep/gateway-drep-profile';
import { canonicalActionId } from '../../action-surveys/shared/action-id';
import { mapBounded } from '../governance/gateway-actions';
import { gatewayFailureReason } from '../../action-surveys/shared/gateway-failure';
import { stakeDelegation } from '../note/stake-delegation';
import type { Choice } from './drep-queue.contract';

const logger = new Logger('DrepQueue');

const unavailable = (what: string, error: unknown): never => {
  logger.warn(`${what} unavailable (${gatewayFailureReason(error)})`);
  throw new ServiceUnavailableException(`${what} is unavailable`);
};

/** Name and voting power from the DRep's on-chain record; either is null when it cannot be read. */
export async function drepSummary(
  chain: BlockfrostService,
  credential: string,
) {
  const [names, profile] = await Promise.all([
    gatewayDrepNames(chain, [credential]),
    gatewayDrepProfile(chain, credential),
  ]);
  return {
    name: names.get(credential) ?? null,
    stake: profile.status === 'found' ? profile.detail.amount : null,
  };
}

/** Of these stake addresses, the ones delegated to the DRep now, read live from the chain. */
export async function delegatedOf(
  chain: BlockfrostService,
  aliases: string[],
  addresses: string[],
): Promise<Set<string>> {
  const targets = await mapBounded(addresses, (address) =>
    stakeDelegation(chain, address)().catch((error) =>
      unavailable('Delegation', error),
    ),
  );
  return new Set(
    addresses.filter((_, i) => {
      const target = targets[i];
      return target !== null && aliases.includes(target);
    }),
  );
}

export interface VoteRow {
  vote: Choice;
  tx_hash: string;
  epoch: number | null;
  cast_at: string | null;
  slot: string | null;
  tx_index: number | null;
}

const voteRows = z.array(
  z.object({
    tx_hash: z.string(),
    vote: z.string(),
    epoch: z.number().int().nullable().optional(),
    slot: z.number().int().nullable().optional(),
    voted_at: z.string().nullable().optional(),
  }),
);
const choices = new Set<string>(['yes', 'no', 'abstain']);
const toSecond = (iso: string) =>
  new Date(iso).toISOString().replace(/\.\d{3}Z$/, 'Z');

/** The DRep's vote in force on each action, keyed by action reference: its newest Yes, No or Abstain. */
export async function drepVotes(
  chain: BlockfrostService,
  credential: string,
  refs: string[],
): Promise<Map<string, VoteRow>> {
  const voter = DRep.from_bech32(credential).to_bech32(true);
  const votes = await mapBounded(refs, async (ref) => {
    try {
      const answer = await chain.readGatewayGovernance<unknown>('votes', {
        voter_role: 'drep',
        voter,
        proposal: canonicalActionId(ref),
        order: 'desc',
        limit: 100,
      });
      const row = voteRows
        .parse(answer.data)
        .find((v) => choices.has(v.vote.toLowerCase()));
      if (!row) return null;
      const vote: VoteRow = {
        vote: row.vote.toLowerCase() as Choice,
        tx_hash: row.tx_hash,
        epoch: row.epoch ?? null,
        cast_at: row.voted_at ? toSecond(row.voted_at) : null,
        slot:
          row.slot === null || row.slot === undefined ? null : String(row.slot),
        tx_index: null,
      };
      return vote;
    } catch (error) {
      return unavailable('DRep votes', error);
    }
  });
  return new Map(
    refs.flatMap((ref, i) => {
      const vote = votes[i];
      return vote ? [[ref, vote] as const] : [];
    }),
  );
}

const treasuryRows = z.array(
  z.object({ epoch: z.number().int(), treasury: z.string().regex(/^\d+$/) }),
);

/** The treasury at the start of the epoch; null when the gateway cannot say. */
export async function latestTreasury(
  chain: BlockfrostService,
  epoch: number,
): Promise<{ treasury: string; epoch: number } | null> {
  try {
    const answer = await chain.readGatewayGovernance<unknown>('treasury', {
      from: epoch,
      to: epoch,
    });
    const [row] = treasuryRows.parse(answer.data);
    return row && row.epoch === epoch
      ? { treasury: row.treasury, epoch }
      : null;
  } catch (error) {
    logger.warn(`Treasury unavailable (${gatewayFailureReason(error)})`);
    return null;
  }
}
