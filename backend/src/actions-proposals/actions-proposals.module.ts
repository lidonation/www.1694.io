import { BudgetInteractionService } from './budget-interaction.service';
import { Module } from '@nestjs/common';
import { ActionsProposalsService } from './actions-proposals.service';
import { ActionsProposalsController } from './actions-proposals.controller';

@Module({
  controllers: [ActionsProposalsController],
  providers: [ActionsProposalsService, BudgetInteractionService],
})
export class ActionsProposalsModule {}
