import { AnalyticsModule } from '../analytics/analytics.module';
import { ActivityController } from '../activity/activity.controller';
import { TreasuryActivityReader } from '../activity/treasury-activity';
import { EarlyTreasuryActivityReader } from '../activity/early-treasury-activity';
import { ActivityService } from '../activity/activity.service';
import { Module } from '@nestjs/common';
import { MiscellaneousController } from './miscellaneous.controller';
import { MiscellaneousService } from './miscellaneous.service';
import { BlockfrostModule } from '../blockfrost/blockfrost.module';
import { KoiosModule } from 'src/koios/koios.module';
import { GatewayActionsModule } from 'src/governance/gateway-actions.module';
import { DrepGatewayReads } from '../voter/drep-gateway-reads';
import { BudgetBallotActivityReader } from '../actions-proposals/budget-ballot-activity';
import { HandleModule } from '../handles/handle.module';

@Module({
  imports: [
    BlockfrostModule,
    KoiosModule,
    GatewayActionsModule,
    AnalyticsModule,
    HandleModule,
  ],
  controllers: [MiscellaneousController, ActivityController],
  providers: [
    MiscellaneousService,
    ActivityService,
    DrepGatewayReads,
    BudgetBallotActivityReader,
    TreasuryActivityReader,
    EarlyTreasuryActivityReader,
  ],
})
export class MiscellaneousModule {}
