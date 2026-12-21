import { ImpactAggregateStore } from './impact-aggregate-store';
import { DrepGatewayReads } from './drep-gateway-reads';
import { Module, forwardRef } from '@nestjs/common';
import { VoterService } from './voter.service';
import { VoterController } from './voter.controller';
import { BlockfrostModule } from '../blockfrost/blockfrost.module';
import { GatewayActionsModule } from '../governance/gateway-actions.module';
import { OgImagesModule } from '../og-images/og-images.module';

@Module({
  imports: [
    BlockfrostModule,
    GatewayActionsModule,
    forwardRef(() => OgImagesModule),
  ],
  controllers: [VoterController],
  providers: [VoterService, DrepGatewayReads, ImpactAggregateStore],
  exports: [VoterService, DrepGatewayReads],
})
export class VoterModule {}
