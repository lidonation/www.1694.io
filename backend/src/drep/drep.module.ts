import { MetadataRateGuard } from './metadata-rate.guard';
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
    ClaimModule,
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
    MiscellaneousService,
    IpfsService,
  ],
})
export class DrepModule {}
