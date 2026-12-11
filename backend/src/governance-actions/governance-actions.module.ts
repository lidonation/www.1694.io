import { Module } from '@nestjs/common';
import { BlockfrostModule } from 'src/blockfrost/blockfrost.module';
import { GovernanceModule } from 'src/governance/governance.module';
import { GovernanceActionRecordService } from './governance-action-record.service';
import { GovernanceActionsController } from './governance-actions.controller';
import { GovernanceActionsService } from './governance-actions.service';

@Module({
  imports: [GovernanceModule, BlockfrostModule],
  controllers: [GovernanceActionsController],
  providers: [GovernanceActionsService, GovernanceActionRecordService],
})
export class GovernanceActionsModule {}
