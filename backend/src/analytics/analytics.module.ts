import { HttpModule } from '@nestjs/axios';
import { Module } from '@nestjs/common';
import { BlockfrostModule } from '../blockfrost/blockfrost.module';
import { GovernanceActionAnalyticsService } from './governance-action-analytics.service';
import { AnalyticsController } from './analytics.controller';
import { AnalyticsService } from './analytics.service';
import { VotingBodiesAnalyticsService } from './voting-bodies-analytics.service';
import { DRepAnalyticsService } from './drep-analytics.service';
import { DelegationAnalyticsService } from './delegation-analytics.service';
import { DRepVotingPowerHistoryController } from './drep-voting-power-history.controller';
import { DRepVotingPowerHistoryService } from './drep-voting-power-history.service';

@Module({
  imports: [BlockfrostModule, HttpModule],
  controllers: [AnalyticsController, DRepVotingPowerHistoryController],
  providers: [
    AnalyticsService,
    DelegationAnalyticsService,
    DRepAnalyticsService,
    DRepVotingPowerHistoryService,
    GovernanceActionAnalyticsService,
    VotingBodiesAnalyticsService,
  ],
})
export class AnalyticsModule {}
