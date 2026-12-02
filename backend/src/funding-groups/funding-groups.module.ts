import { Module } from '@nestjs/common';
import { FundingGroupsController } from './funding-groups.controller';
import { FundingGroupsService } from './funding-groups.service';
@Module({
  controllers: [FundingGroupsController],
  providers: [FundingGroupsService],
  exports: [FundingGroupsService],
})
export class FundingGroupsModule {}
