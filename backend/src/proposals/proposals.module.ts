import { ProposalVotesService } from './proposal-votes.service';
import { BlockfrostModule } from 'src/blockfrost/blockfrost.module';
import { GatewayActionsModule } from 'src/governance/gateway-actions.module';
import { Module } from '@nestjs/common';
import { ProposalsController } from './proposals.controller';
import { ProposalsService } from './proposals.service';

@Module({
  imports: [BlockfrostModule, GatewayActionsModule],
  controllers: [ProposalsController],
  providers: [ProposalsService, ProposalVotesService],
  exports: [ProposalsService],
})
export class ProposalsModule {}
