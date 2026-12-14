import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { BlockfrostModule } from '../blockfrost/blockfrost.module';
import { MetadataFetcher } from '../drep/metadata-fetcher';
import { GatewayActionsModule } from '../governance/gateway-actions.module';
import { IpfsModule } from '../ipfs/ipfs.module';
import { ActionSurveysController } from './action-surveys.controller';
import { ActionSurveysService } from './action-surveys.service';
import { GatewaySurveys } from './gateway-surveys';
import { SurveyPublisher } from './survey-publisher';
import { SurveysReadController } from './surveys-read.controller';
import { SurveysReadService } from './surveys-read.service';

@Module({
  imports: [AuthModule, BlockfrostModule, GatewayActionsModule, IpfsModule],
  controllers: [ActionSurveysController, SurveysReadController],
  providers: [
    ActionSurveysService,
    GatewaySurveys,
    MetadataFetcher,
    SurveyPublisher,
    SurveysReadService,
  ],
  exports: [ActionSurveysService, GatewaySurveys],
})
export class ActionSurveysModule {}
