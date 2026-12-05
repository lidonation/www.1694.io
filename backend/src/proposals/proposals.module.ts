import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { AppProposalAdapter } from './app-proposal.adapter';
import { DbsyncGovernanceAdapter } from './dbsync-governance.adapter';
import { GovernancePowerController } from './governance-power.controller';
import { governanceReadOptions } from './governance-read.config';
import { GOVERNANCE_READ_OPTIONS } from './governance-read.contract';
import { ProposalsController } from './proposals.controller';
import { ProposalsService } from './proposals.service';

@Module({
  imports: [ConfigModule],
  controllers: [ProposalsController, GovernancePowerController],
  providers: [
    ProposalsService,
    AppProposalAdapter,
    DbsyncGovernanceAdapter,
    {
      provide: GOVERNANCE_READ_OPTIONS,
      inject: [ConfigService],
      useFactory: governanceReadOptions,
    },
  ],
})
export class ProposalsModule {}
