import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { BlockfrostModule } from '../blockfrost/blockfrost.module';
import { MetadataFetcher } from '../drep/metadata-fetcher';
import { MetadataRateGuard } from '../drep/metadata-rate.guard';
import { GatewayActionsModule } from '../governance/gateway-actions.module';
import { IpfsModule } from '../ipfs/ipfs.module';
import { VotingCenterFeesModule } from '../voting-center-fees/voting-center-fees.module';
import { ActionSurveysController } from './action-surveys.controller';
import { ActionSurveysService } from './action-surveys.service';
import { GatewaySurveys } from './gateway-surveys';
import { GovtoolSurveyProvider } from './govtool-survey-provider';
import { GovtoolSurveysController } from './govtool-surveys.controller';
import { SurveyAnchorsController } from './survey-anchors.controller';
import { SurveyAnchorsService } from './survey-anchors.service';
import { SurveyAnswerProgressController } from './survey-answer-progress.controller';
import { SurveyAnswerProgressService } from './survey-answer-progress.service';
import { SurveyBuildController } from './survey-build.controller';
import { SurveyBuildService } from './survey-build.service';
import { SurveyPublisher } from './survey-publisher';
import { SurveyRecordsController } from './survey-records.controller';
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
    GovtoolSurveysController,
    SurveysReadController,
    SurveyRecordsController,
    SurveyBuildController,
    SurveyAnchorsController,
    SurveyAnswerProgressController,
  ],
  providers: [
    ActionSurveysService,
    GatewaySurveys,
    GovtoolSurveyProvider,
    MetadataFetcher,
    MetadataRateGuard,
    SurveyAnchorsService,
    SurveyAnswerProgressService,
    SurveyBuildService,
    SurveyPublisher,
    SurveysReadService,
  ],
  exports: [ActionSurveysService, GatewaySurveys],
})
export class ActionSurveysModule {}
