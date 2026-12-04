import { Module } from '@nestjs/common';
import { GovernanceModule } from 'src/governance/governance.module';
import { EntitiesController } from './entities.controller';
import { EntitiesService } from './entities.service';

@Module({
  imports: [GovernanceModule],
  controllers: [EntitiesController],
  providers: [EntitiesService],
})
export class EntitiesModule {}
