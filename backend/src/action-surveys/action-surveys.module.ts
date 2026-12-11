import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { BlockfrostModule } from '../blockfrost/blockfrost.module';
import { EntityReviewModule } from '../entity-review/entity-review.module';
import { GatewayActionsModule } from '../governance/gateway-actions.module';
import { IpfsModule } from '../ipfs/ipfs.module';
import { ActionSurveysController } from './action-surveys.controller';
import { ActionSurveysService } from './action-surveys.service';
import { SurveyPublisher } from './survey-publisher';

@Module({
  imports: [
    AuthModule,
    BlockfrostModule,
    EntityReviewModule,
    GatewayActionsModule,
    IpfsModule,
  ],
  controllers: [ActionSurveysController],
  providers: [ActionSurveysService, SurveyPublisher],
  exports: [ActionSurveysService],
})
export class ActionSurveysModule {}
