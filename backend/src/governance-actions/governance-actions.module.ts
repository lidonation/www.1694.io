import { Module } from '@nestjs/common';
import { GovernanceModule } from 'src/governance/governance.module';
import { GovernanceActionsController } from './governance-actions.controller';
import { GovernanceActionsService } from './governance-actions.service';

@Module({
  imports: [GovernanceModule],
  controllers: [GovernanceActionsController],
  providers: [GovernanceActionsService],
})
export class GovernanceActionsModule {}
