import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { BlockfrostModule } from '../blockfrost/blockfrost.module';
import { MetadataFetcher } from '../drep/metadata-fetcher';
import { GatewayActionsModule } from '../governance/gateway-actions.module';
import { IpfsModule } from '../ipfs/ipfs.module';
import { VotingCenterFeesModule } from '../voting-center-fees/voting-center-fees.module';
import { ActionSurveysController } from './action-surveys.controller';
import { ActionSurveysService } from './action-surveys.service';
import { GatewaySurveys } from './gateway-surveys';
import { SurveyBuildController } from './survey-build.controller';
import { SurveyBuildService } from './survey-build.service';
import { SurveyPublisher } from './survey-publisher';
import { SurveysReadController } from './surveys-read.controller';
import { SurveysReadService } from './surveys-read.service';

@Module({
  imports: [
    AuthModule,
    BlockfrostModule,
    GatewayActionsModule,
    IpfsModule,
    VotingCenterFeesModule,
  ],
  controllers: [
    ActionSurveysController,
    SurveysReadController,
    SurveyBuildController,
  ],
  providers: [
    ActionSurveysService,
    GatewaySurveys,
    MetadataFetcher,
    SurveyBuildService,
    SurveyPublisher,
    SurveysReadService,
  ],
  exports: [ActionSurveysService, GatewaySurveys],
})
export class ActionSurveysModule {}
