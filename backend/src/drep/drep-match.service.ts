import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { z } from 'zod';
import type { GatewayGovernanceEnvelope } from '../blockfrost/gateway-governance';
import { BlockfrostService } from '../blockfrost/blockfrost.service';
import { canonicalActionId } from '../governance/action-id';
import { snapshotDrepAlias } from '../governance/delegator-stake.sql';
import type { DrepMatches } from '../governance/drep-match.contract';
import { matchScore } from '../governance/drep-match';
import { isVotingOption } from '../governance/drep-stake.util';
import {
  readIndexedSignals,
  verifySignalSnapshot,
} from '../voting-center/delegator-signals';

const MAX_VOTE_BATCH = 25;
const votes = z.array(
  z.object({
    voter: z.string().min(1),
    proposal_id: z.string().min(1),
    vote: z.enum(['yes', 'no', 'abstain']),
  }),
);

@Injectable()
export class DrepMatchService {
  constructor(
    private readonly db: DataSource,
    private readonly gateway: BlockfrostService,
  ) {}

  async read(credential: string): Promise<DrepMatches | undefined> {
    try {
      const { cursor, answers } = await this.db.transaction(
        'REPEATABLE READ',
        (db) => readIndexedSignals(db, credential),
      );
      await verifySignalSnapshot(this.gateway, cursor, answers);
      if (!answers.length) return undefined;
      const signal = AbortSignal.timeout(8_000);
      let point:
        | Pick<GatewayGovernanceEnvelope<unknown>, 'block_height' | 'slot'>
        | undefined;
      const counts = new Map<string, { matched: number; shared: number }>();
      for (let start = 0; start < answers.length; start += MAX_VOTE_BATCH) {
        const actions = answers.slice(start, start + MAX_VOTE_BATCH);
        const choices = new Map(
          actions.map(({ action, choice }) => [
            canonicalActionId(action),
            choice,
          ]),
        );
        const batch = await this.gateway.readGatewayGovernance(
          'votes/latest',
          { ids: actions.map(({ action }) => action).join(',') },
          signal,
        );
        if (BigInt(batch.slot) < BigInt(cursor.slot))
          throw new Error('DRep votes are behind the signal snapshot');
        if (
          point &&
          (point.block_height !== batch.block_height ||
            point.slot !== batch.slot)
        )
          throw new Error('DRep vote snapshot changed');
        if (batch.next_cursor !== null)
          throw new Error('Incomplete compact DRep votes');
        point = { block_height: batch.block_height, slot: batch.slot };

        const seen = new Set<string>();
        for (const row of votes.parse(batch.data)) {
          const choice = choices.get(row.proposal_id);
          if (!choice) throw new Error('Unexpected DRep vote');
          if (isVotingOption(row.voter)) continue;
          const id = snapshotDrepAlias(row.voter);
          const key = `${row.proposal_id}:${id}`;
          if (seen.has(key)) throw new Error('Duplicate counted DRep vote');
          seen.add(key);
          const count = counts.get(id) ?? { matched: 0, shared: 0 };
          count.shared++;
          if (row.vote === choice) count.matched++;
          counts.set(id, count);
        }
      }
      return new Map(
        Array.from(counts, ([id, count]) => [
          id,
          matchScore(count.matched, count.shared),
        ]),
      );
    } catch (error) {
      throw new ServiceUnavailableException('DRep match unavailable', {
        cause: error,
      });
    }
  }
}
