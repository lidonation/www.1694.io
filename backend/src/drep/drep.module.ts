import { ActionSurveysModule } from '../action-surveys/action-surveys.module';
import { GatewayActionsModule } from '../governance/gateway-actions.module';
import { AuthModule } from '../auth/auth.module';
import { DrepMatchService } from './drep-match.service';
import { MetadataRateGuard } from './metadata-rate.guard';
import { DrepMediaService } from './drep-media.service';
import { MetadataFetcher } from './metadata-fetcher';
import { Module } from '@nestjs/common';
import { DrepController } from './drep.controller';
import { DrepService } from './drep.service';
import { VoterModule } from 'src/voter/voter.module';
import { BlockfrostModule } from '../blockfrost/blockfrost.module';
import { KoiosModule } from 'src/koios/koios.module';
import { MiscellaneousService } from 'src/miscellaneous/miscellaneous.service';
import { IpfsService } from 'src/ipfs/ipfs.service';
import { GovernanceModule } from 'src/governance/governance.module';
import { ClaimModule } from './claim.module';

@Module({
  imports: [
    ActionSurveysModule,
    GatewayActionsModule,
    ClaimModule,
    AuthModule,
    GovernanceModule,
    BlockfrostModule,
    KoiosModule,
    VoterModule,
  ],
  controllers: [DrepController],
  providers: [
    MetadataRateGuard,
    MetadataFetcher,
    DrepService,
    DrepMatchService,
    DrepMediaService,
    MiscellaneousService,
    IpfsService,
  ],
})
export class DrepModule {}
