import { AnalyticsModule } from '../analytics/analytics.module';
import { ActivityController } from '../activity/activity.controller';
import { ActivityService } from '../activity/activity.service';
import { Module } from '@nestjs/common';
import { MiscellaneousController } from './miscellaneous.controller';
import { MiscellaneousService } from './miscellaneous.service';
import { BlockfrostModule } from '../blockfrost/blockfrost.module';
import { KoiosModule } from 'src/koios/koios.module';
import { GatewayActionsModule } from 'src/governance/gateway-actions.module';
import { IpfsService } from 'src/ipfs/ipfs.service';
import { DrepGatewayReads } from '../voter/drep-gateway-reads';
import { BudgetBallotActivityReader } from '../actions-proposals/budget-ballot-activity';

@Module({
  imports: [
    BlockfrostModule,
    KoiosModule,
    GatewayActionsModule,
    AnalyticsModule,
  ],
  controllers: [MiscellaneousController, ActivityController],
  providers: [
    MiscellaneousService,
    IpfsService,
    ActivityService,
    DrepGatewayReads,
    BudgetBallotActivityReader,
  ],
})
export class MiscellaneousModule {}
