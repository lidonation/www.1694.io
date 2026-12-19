import { ImpactAggregateStore } from './impact-aggregate-store';
import { DrepGatewayReads } from './drep-gateway-reads';
import { Module } from '@nestjs/common';
import { VoterService } from './voter.service';
import { VoterController } from './voter.controller';
import { BlockfrostModule } from '../blockfrost/blockfrost.module';
import { GatewayActionsModule } from '../governance/gateway-actions.module';

@Module({
  imports: [BlockfrostModule, GatewayActionsModule],
  controllers: [VoterController],
  providers: [VoterService, DrepGatewayReads, ImpactAggregateStore],
  exports: [VoterService, DrepGatewayReads],
})
export class VoterModule {}
