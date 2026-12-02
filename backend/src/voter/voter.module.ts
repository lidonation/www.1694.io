import { ImpactAggregateStore } from './impact-aggregate-store';
import { ChainHistoryStore } from './chain-history-store';
import { ChainHistorySource } from './chain-history-source';
import { Module } from '@nestjs/common';
import { VoterService } from './voter.service';
import { VoterController } from './voter.controller';
import { BlockfrostModule } from '../blockfrost/blockfrost.module';

@Module({
  imports: [BlockfrostModule],
  controllers: [VoterController],
  providers: [
    VoterService,
    ChainHistorySource,
    ChainHistoryStore,
    ImpactAggregateStore,
  ],
  exports: [VoterService, ChainHistorySource],
})
export class VoterModule {}
