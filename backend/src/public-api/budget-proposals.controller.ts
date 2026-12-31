import { Controller } from '@nestjs/common';
import { BudgetProposals } from './budget-proposals.reader';
import {
  getBudgetProposal,
  listBudgetProposals,
} from './budget-proposals.routes';
import {
  pageInfo,
  type RouteAnswer,
  type RouteInput,
  sourceFreshness,
} from './contract';
import { Input, PublicRoute } from './public-route';

@Controller()
export class PublicBudgetProposalsController {
  constructor(private readonly proposals: BudgetProposals) {}

  @PublicRoute(listBudgetProposals)
  async list(
    @Input() input: RouteInput<typeof listBudgetProposals>,
  ): Promise<RouteAnswer<typeof listBudgetProposals>> {
    const { rows, total, readAt } = await this.proposals.list(input);
    return {
      data: rows,
      page: pageInfo(total, input),
      freshness: sourceFreshness(readAt),
    };
  }

  @PublicRoute(getBudgetProposal)
  async read(
    @Input() { id }: RouteInput<typeof getBudgetProposal>,
  ): Promise<RouteAnswer<typeof getBudgetProposal>> {
    const { data, readAt } = await this.proposals.record(id);
    return { data, freshness: sourceFreshness(readAt) };
  }
}
