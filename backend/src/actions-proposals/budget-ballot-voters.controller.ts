import { Controller, Get, Logger, Param, Query } from '@nestjs/common';
import { z } from 'zod';
import { pageNumber, pageSize, ZodValidationPipe } from '../common/validation';
import { BlockfrostService } from '../blockfrost/blockfrost.service';
import { gatewayDrepNames } from '../drep/gateway-drep-names';
import { budgetId } from './budget-interaction.schemas';
import { EkklesiaResultsReader } from './ekklesia-results.reader';
import { syncedProposalId } from './synced-proposal.contract';

export const budgetBallotVotersQuery = z.object({
  page: pageNumber(1).pipe(z.number().max(1000000)),
  // Each row's name is one profile read, so a page stays small.
  pageSize: pageSize(10, 50),
});

const logger = new Logger('BudgetBallotVoters');

@Controller('actions-proposals')
export class BudgetBallotVotersController {
  constructor(
    private readonly results: EkklesiaResultsReader,
    private readonly chain: BlockfrostService,
  ) {}

  @Get(':id/budget-ballot-voters')
  async voters(
    @Param(
      'id',
      new ZodValidationPipe(
        z.union([budgetId, z.string().regex(syncedProposalId)]),
      ),
    )
    id: string,
    @Query(new ZodValidationPipe(budgetBallotVotersQuery))
    query: z.infer<typeof budgetBallotVotersQuery>,
  ) {
    const page = await this.results.voters(id, query.page, query.pageSize);
    const ids = page.items.flatMap(({ drepId }) => (drepId ? [drepId] : []));
    if (!ids.length) return page;
    // Names are a courtesy: the local voter list is served even if the gateway is down.
    const names = await gatewayDrepNames(this.chain, ids).catch(
      (error: unknown) => {
        logger.warn(
          `DRep names unavailable: ${error instanceof Error ? error.message : 'unknown error'}`,
        );
        return new Map<string, string | null>();
      },
    );
    return {
      ...page,
      items: page.items.map((item) => ({
        ...item,
        name: (item.drepId && names.get(item.drepId)) || null,
      })),
    };
  }
}
