import { CycleProposalsService } from './cycle-proposals.service';
import { FundingGroupsModule } from '../funding-groups/funding-groups.module';
import { BUDGET_POLL_REGISTRY } from './budget-registry.contract';
import { LocalBudgetPollRegistry } from './budget-poll-registry';
import { BudgetInteractionService } from './budget-interaction.service';
import { Module } from '@nestjs/common';
import { ActionsProposalsService } from './actions-proposals.service';
import { ActionsProposalsController } from './actions-proposals.controller';

@Module({
  imports: [FundingGroupsModule],
  controllers: [ActionsProposalsController],
  providers: [
    ActionsProposalsService,
    CycleProposalsService,
    BudgetInteractionService,
    LocalBudgetPollRegistry,
    { provide: BUDGET_POLL_REGISTRY, useExisting: LocalBudgetPollRegistry },
  ],
})
export class ActionsProposalsModule {}
