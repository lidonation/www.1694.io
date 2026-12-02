import { ProposalsModule } from '../proposals/proposals.module';
import { CycleMandateService } from './cycle-mandate.service';
import { Module } from '@nestjs/common';
import { FundingGroupsController } from './funding-groups.controller';
import { FundingGroupsService } from './funding-groups.service';
@Module({
  imports: [ProposalsModule],
  controllers: [FundingGroupsController],
  providers: [FundingGroupsService, CycleMandateService],
  exports: [FundingGroupsService, CycleMandateService],
})
export class FundingGroupsModule {}
