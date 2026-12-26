import { Module } from '@nestjs/common';
import { BlockfrostModule } from 'src/blockfrost/blockfrost.module';
import { ConstitutionModule } from 'src/constitution/constitution.module';
import { GovernanceModule } from 'src/governance/governance.module';
import { ActionForceService } from './action-force.service';
import { GovernanceActionRecordService } from './governance-action-record.service';
import { GovernanceActionsController } from './governance-actions.controller';
import { GovernanceActionsService } from './governance-actions.service';

@Module({
  imports: [GovernanceModule, BlockfrostModule, ConstitutionModule],
  controllers: [GovernanceActionsController],
  providers: [
    GovernanceActionsService,
    GovernanceActionRecordService,
    ActionForceService,
  ],
})
export class GovernanceActionsModule {}
