import { Module } from '@nestjs/common';
import { BlockfrostModule } from '../blockfrost/blockfrost.module';
import { GovernanceActionAnalyticsService } from './governance-action-analytics.service';
import { AnalyticsController } from './analytics.controller';
import { AnalyticsService } from './analytics.service';
import { VotingBodiesAnalyticsService } from './voting-bodies-analytics.service';
import { DRepAnalyticsService } from './drep-analytics.service';
import { DelegationAnalyticsService } from './delegation-analytics.service';

@Module({
  imports: [BlockfrostModule],
  controllers: [AnalyticsController],
  providers: [
    AnalyticsService,
    DelegationAnalyticsService,
    DRepAnalyticsService,
    GovernanceActionAnalyticsService,
    VotingBodiesAnalyticsService,
  ],
})
export class AnalyticsModule {}
