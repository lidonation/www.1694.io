import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { z } from 'zod';
import type { GatewayGovernanceEnvelope } from '../blockfrost/gateway-governance';
import { BlockfrostService } from '../blockfrost/blockfrost.service';
import { snapshotDrepAlias } from '../governance/delegator-stake.sql';
import type { DrepMatches } from '../governance/drep-match.contract';
import { matchScore } from '../governance/drep-match';
import { isVotingOption } from '../governance/drep-stake.util';
import { mapBounded } from '../governance/gateway-actions';
import { ChainHistorySource } from '../voter/chain-history-source';
import {
  readIndexedSignals,
  verifySignalSnapshot,
} from '../voting-center/delegator-signals';

const votes = z
  .array(
    z.object({
      voter: z.string().min(1),
      proposal_id: z.string().min(1),
      voter_role: z.string(),
      counted: z.boolean(),
      vote: z.enum(['yes', 'no', 'abstain']),
    }),
  )
  .max(100);

@Injectable()
export class DrepMatchService {
  constructor(
    private readonly db: DataSource,
    private readonly history: ChainHistorySource,
    private readonly gateway: BlockfrostService,
  ) {}

  async read(credential: string): Promise<DrepMatches | undefined> {
    try {
      const { cursor, answers } = await this.db.transaction(
        'REPEATABLE READ',
        (db) => readIndexedSignals(db, credential),
      );
      await this.history.readSnapshot((query, tip) =>
        verifySignalSnapshot(query, tip, cursor, answers),
      );
      if (!answers.length) return undefined;
      const signal = AbortSignal.timeout(8_000);
      let point: Pick<
        GatewayGovernanceEnvelope<unknown>,
        'block_height' | 'slot'
      >;
      const verifyPoint = (page: GatewayGovernanceEnvelope<unknown>) => {
        if (BigInt(page.slot) < BigInt(cursor.slot))
          throw new Error('DRep votes are behind the signal snapshot');
        if (
          point &&
          (point.block_height !== page.block_height || point.slot !== page.slot)
        )
          throw new Error('DRep vote snapshot changed');
        point = page;
      };
      const pages = await mapBounded(answers, async (answer) => ({
        choice: answer.choice,
        rows: await this.actionVotes(answer.id, signal, verifyPoint),
      }));
      const counts = new Map<string, { matched: number; shared: number }>();
      for (const { choice, rows } of pages) {
        for (const [id, vote] of rows) {
          const count = counts.get(id) ?? { matched: 0, shared: 0 };
          count.shared++;
          if (vote === choice) count.matched++;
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

  private async actionVotes(
    proposal: string,
    signal: AbortSignal,
    verifyPoint: (page: GatewayGovernanceEnvelope<unknown>) => void,
  ) {
    const result = new Map<string, 'yes' | 'no' | 'abstain'>();
    const cursors = new Set<string>();
    let after: string | undefined;
    do {
      const page = await this.gateway.readGatewayGovernance(
        'votes',
        {
          proposal,
          voter_role: 'drep',
          limit: 100,
          ...(after ? { after } : {}),
        },
        signal,
      );
      verifyPoint(page);
      for (const row of votes.parse(page.data)) {
        if (row.proposal_id !== proposal || row.voter_role !== 'drep')
          throw new Error('Unexpected DRep vote');
        if (!row.counted || isVotingOption(row.voter)) continue;
        const id = snapshotDrepAlias(row.voter);
        if (result.has(id)) throw new Error('Duplicate counted DRep vote');
        result.set(id, row.vote);
      }
      after = page.next_cursor ?? undefined;
      if (after) {
        if (cursors.has(after)) throw new Error('DRep vote cursor repeated');
        cursors.add(after);
      }
    } while (after);
    return result;
  }
}
