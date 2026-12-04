import { Module } from '@nestjs/common';
import { GovernanceModule } from 'src/governance/governance.module';
import { EntityFundsService } from './entity-funds.service';

@Module({
  imports: [GovernanceModule],
  providers: [EntityFundsService],
  exports: [EntityFundsService],
})
export class EntityFundsModule {}
