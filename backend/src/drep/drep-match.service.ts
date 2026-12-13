import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { z } from 'zod';
import { BlockfrostService } from '../blockfrost/blockfrost.service';
import { canonicalActionId } from '../governance/action-id';
import { snapshotDrepAlias } from '../governance/delegator-stake.sql';
import type { DrepMatches } from '../governance/drep-match.contract';
import { matchScore } from '../governance/drep-match';
import { isVotingOption } from '../governance/drep-stake.util';
import { ActionSurveysService } from '../action-surveys/action-surveys.service';
import { GatewayActions, mapBounded } from '../governance/gateway-actions';
import { readSignals } from '../voting-center/delegator-signals';

/** The gateway caps a `votes/latest` request at 25 action IDs. */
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
    private readonly gateway: BlockfrostService,
    private readonly surveys: ActionSurveysService,
    private readonly actions: GatewayActions,
  ) {}

  async read(credential: string): Promise<DrepMatches | undefined> {
    try {
      const { snapshot, answers } = await readSignals(
        this.surveys.source(),
        this.actions,
        credential,
      );
      if (!answers.length) return undefined;
      const signal = AbortSignal.timeout(8_000);
      const batches: (typeof answers)[] = [];
      for (let start = 0; start < answers.length; start += MAX_VOTE_BATCH)
        batches.push(answers.slice(start, start + MAX_VOTE_BATCH));
      // Read the batches concurrently; every page must share one snapshot.
      const reads = await mapBounded(batches, async (actions) => ({
        actions,
        page: await this.gateway.readGatewayGovernance(
          'votes/latest',
          { ids: actions.map(({ action }) => action).join(',') },
          signal,
        ),
      }));
      const point = reads[0].page;
      const counts = new Map<string, { matched: number; shared: number }>();
      for (const { actions, page } of reads) {
        if (BigInt(page.slot) < BigInt(snapshot.slot))
          throw new Error('DRep votes are behind the signal snapshot');
        if (
          point.block_height !== page.block_height ||
          point.slot !== page.slot
        )
          throw new Error('DRep vote snapshot changed');
        if (page.next_cursor !== null)
          throw new Error('Incomplete compact DRep votes');

        const choices = new Map(
          actions.map(({ action, choice }) => [
            canonicalActionId(action),
            choice,
          ]),
        );
        const seen = new Set<string>();
        for (const row of votes.parse(page.data)) {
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
