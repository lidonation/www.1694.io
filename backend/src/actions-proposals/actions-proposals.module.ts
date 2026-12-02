import { BUDGET_POLL_REGISTRY } from './budget-registry.contract';
import { LocalBudgetPollRegistry } from './budget-poll-registry';
import { BudgetInteractionService } from './budget-interaction.service';
import { Module } from '@nestjs/common';
import { ActionsProposalsService } from './actions-proposals.service';
import { ActionsProposalsController } from './actions-proposals.controller';

@Module({
  controllers: [ActionsProposalsController],
  providers: [
    ActionsProposalsService,
    BudgetInteractionService,
    LocalBudgetPollRegistry,
    { provide: BUDGET_POLL_REGISTRY, useExisting: LocalBudgetPollRegistry },
  ],
})
export class ActionsProposalsModule {}
