import { Module } from '@nestjs/common';
import { GovernanceModule } from 'src/governance/governance.module';
import { EntityAwardsModule } from './entity-awards.module';
import { EntityFundsModule } from './entity-funds.module';
import { EntitiesController } from './entities.controller';
import { EntitiesService } from './entities.service';

@Module({
  imports: [GovernanceModule, EntityAwardsModule, EntityFundsModule],
  controllers: [EntitiesController],
  providers: [EntitiesService],
})
export class EntitiesModule {}
